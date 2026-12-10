import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { ESIGN_BUCKET, ESIGN_COST, ESIGN_CONSENT } from './policy.ts';
import { buildSignedPdf, hashPdf, type SignedEvidence } from './signed-pdf.ts';

export function createSignatureService(db: SupabaseClient) {
  async function rpc(name: string, args: Record<string, unknown>): Promise<any> {
    const { data, error } = await db.rpc(name, args); if (error) throw error; return data;
  }
  async function load(id: string): Promise<any> {
    const { data, error } = await db.from('esign_requests').select('*, esign_recipients(*), esign_fields(*)').eq('id', id).single();
    if (error || !data) throw new Error('Waiver not found.'); return data;
  }
  async function enabled(org: string): Promise<boolean> {
    const { data, error } = await db.from('esign_settings').select('enabled').eq('org_id', org).maybeSingle();
    return !error && data?.enabled === true;
  }
  async function document(key: string): Promise<Uint8Array> {
    const { data, error } = await db.storage.from(ESIGN_BUCKET).download(key);
    if (error || !data) throw new Error('The PDF is temporarily unavailable. Please try again.');
    return new Uint8Array(await data.arrayBuffer());
  }
  async function link(key: string, seconds: number): Promise<string> {
    const { data, error } = await db.storage.from(ESIGN_BUCKET).createSignedUrl(key, seconds, { download: true });
    if (error || !data) throw new Error('Unable to prepare the private PDF link.'); return data.signedUrl;
  }
  async function finalize(row: any): Promise<any> {
    if (row.final_storage_key) return row;
    const bytes = await buildSignedPdf(await document(row.source_storage_key), row as SignedEvidence);
    const hash = await hashPdf(bytes); const key = `${row.org_id}/${row.id}/signed-${hash}.pdf`;
    const { error } = await db.storage.from(ESIGN_BUCKET).upload(key, bytes, { contentType: 'application/pdf', upsert: false });
    if (error) {
      // A concurrent finalizer may have stored these exact evidence-addressed bytes already.
      const existing = await document(key).catch(() => null);
      if (!existing || await hashPdf(existing) !== hash) throw error;
    }
    await rpc('esign_finalize', { p_request_id: row.id, p_storage_key: key, p_sha256: hash, p_size: bytes.byteLength });
    return await load(row.id); // First finalizer wins. All later downloads use that exact recorded object.
  }
  /** seq > 0 is a staff-requested resend of the invitation: its own identity, so it is delivered once and never replayed. */
  async function email(row: any, address: string, name: string, kind: string, recipientId: string | null, actionUrl: string, seq = 0): Promise<string> {
    const normalized = address.trim().toLowerCase();
    const addrHash = await hashPdf(new TextEncoder().encode(normalized));
    const id = `esign-${kind}-${row.id}-${addrHash}${seq ? `-r${seq}` : ''}`;
    const { error: insertError } = await db.from('esign_email_dispatches').insert({ message_id: id, request_id: row.id, recipient_id: recipientId, kind: seq ? 'reminder' : kind });
    if (insertError && insertError.code !== '23505') throw insertError;
    // Claim atomically; a crashed claim can be resumed. Provider idempotency protects even an ambiguous enqueue.
    const { data: claims, error: claimError } = await db.from('esign_email_dispatches')
      .update({ status: 'processing', updated_at: new Date().toISOString() })
      .eq('message_id', id).or(`status.eq.queued,status.eq.failed,and(status.eq.processing,updated_at.lt.${new Date(Date.now() - 120000).toISOString()})`).select('message_id');
    if (claimError) throw claimError; if (!claims?.length) return 'unchanged';
    const { data: org, error: orgError } = await db.from('organizations').select('name').eq('id', row.org_id).single();
    if (orgError) throw orgError;
    try {
      const { data, error } = await db.functions.invoke('send-transactional-email', { body: {
        templateName: 'esign-notice', recipientEmail: normalized, idempotencyKey: id,
        templateData: { kind, name, orgName: org?.name, title: row.title, message: row.message, actionUrl },
      } });
      if (error || (!data?.success && data?.reason !== 'email_suppressed')) {
        // Record why the email sender refused, so a stuck notice can be diagnosed from logs (no recipient data).
        const ctx = (error as any)?.context;
        const detail = ctx && typeof ctx.text === 'function' ? await ctx.text().catch(() => '') : JSON.stringify(data ?? null);
        console.error('esign email refused', kind, ctx?.status ?? 'no-status', String(detail).slice(0, 300));
        throw new Error('Email is waiting for retry.');
      }
      const outcome = data?.reason === 'email_suppressed' ? 'suppressed' : 'enqueued';
      const { error: updateError } = await db.from('esign_email_dispatches').update({ status: outcome, updated_at: new Date().toISOString() }).eq('message_id', id);
      if (updateError) throw updateError;
      return outcome;
    } catch (error) {
      await db.from('esign_email_dispatches').update({ status: 'failed', updated_at: new Date().toISOString() }).eq('message_id', id);
      throw error;
    }
  }
  const site = () => {
    const configured = Deno.env.get('SITE_URL') || 'https://www.rentalwaivers.com';
    const parsed = new URL(configured);
    if (parsed.protocol !== 'https:' || !['rentalwaivers.com', 'www.rentalwaivers.com'].includes(parsed.host)) throw new Error('Signature email address is not configured.');
    return parsed.origin;
  };
  async function reconcile(id: string): Promise<void> {
    let row = await load(id); if (!await enabled(row.org_id) || row.status === 'draft') return;
    if (row.status === 'completed') row = await finalize(row);
    if (['sent', 'partially_signed'].includes(row.status)) {
      for (const r of row.esign_recipients.filter((r: any) => ['sent', 'viewed'].includes(r.status))) {
        const { data: token, error } = await db.from('esign_recipient_tokens').select('token').eq('recipient_id', r.id).is('revoked_at', null).single();
        if (error || !token) throw new Error('Signing link unavailable.');
        await email(row, r.email, r.name, 'invitation', r.id, `${site()}/esign/sign/${token.token}`);
      }
      return;
    }
    const kind = row.status;
    if (!['completed', 'declined', 'voided', 'expired'].includes(kind)) return;
    const actionUrl = kind === 'completed' ? await link(row.final_storage_key, 7 * 24 * 60 * 60) : '';
    const targets = new Map<string, { name: string; id: string | null }>();
    for (const r of row.esign_recipients) {
      if (kind === 'completed' || r.status !== 'pending') targets.set(r.email, { name: r.name, id: r.id });
    }
    const { data: admins, error: adminsError } = await db.from('user_roles').select('user_id').eq('org_id', row.org_id).eq('role', 'admin');
    if (adminsError) throw adminsError;
    const userIds = [...new Set([row.created_by, ...(admins ?? []).map(r => r.user_id)])];
    const { data: profiles, error: profileError } = await db.from('profiles').select('email').eq('org_id', row.org_id).in('user_id', userIds);
    if (profileError) throw profileError;
    for (const p of profiles ?? []) if (p.email) targets.set(p.email.trim().toLowerCase(), { name: 'there', id: null });
    for (const [address, target] of targets) await email(row, address, target.name, kind, target.id, actionUrl);
  }
  async function send(userId: string, orgId: string, id: string): Promise<any> {
    const row = await load(id); if (row.org_id !== orgId) return { outcome: 'forbidden' };
    if (row.status === 'draft') {
      // Verify the immutable source and font/rotation support before holding any credits.
      const source = await document(row.source_storage_key);
      await buildSignedPdf(source, { ...row, sent_at: new Date().toISOString() }, true);
      const { data: blocked, error } = await db.from('suppressed_emails').select('id').in('email', row.esign_recipients.map((r: any) => r.email));
      if (error) throw new Error('Unable to verify email availability. Please try again.');
      if (blocked?.length) return { outcome: 'email_suppressed' };
    }
    const result = await rpc('esign_send', { p_user_id: userId, p_org_id: orgId, p_request_id: id, p_cost: ESIGN_COST });
    if (['sent', 'duplicate'].includes(result.outcome)) {
      try { await reconcile(id); } catch (e) { console.error('esign send awaiting recovery', e instanceof Error ? e.message : 'error'); return { outcome: result.outcome, status: result.status ?? 'sent', email_pending: true }; }
    }
    return { outcome: result.outcome, status: result.status ?? 'sent' }; // Never return recipient tokens to staff.
  }
  async function guest(action: string, token: string, values: Record<string, unknown>, consent: boolean, reason: string, ip: string, agent: string): Promise<any> {
    const { data: tok, error } = await db.from('esign_recipient_tokens').select('recipient_id, request_id').eq('token', token).maybeSingle();
    if (error) throw error; if (!tok) return { outcome: 'not_found' };
    const row = await load(tok.request_id); if (!await enabled(row.org_id)) return { outcome: 'unavailable' };
    if (action === 'recipient_open') {
      const opened = await rpc('esign_recipient_open', { p_token: token, p_ip_address: ip, p_user_agent: agent });
      let finalUrl: string | null = null;
      if (opened.outcome === 'completed') {
        try { const final = await finalize(await load(tok.request_id)); finalUrl = await link(final.final_storage_key, 60); }
        catch { /* The scheduled recovery retries; never claim a missing PDF exists. */ }
      }
      return { outcome: opened.outcome, title: opened.title, org_name: opened.org_name, message: opened.message, expires_at: opened.expires_at,
        recipient: opened.recipient, fields: opened.fields ?? [], pages: opened.pages ?? [],
        document_url: ['ready', 'signed', 'completed'].includes(opened.outcome) ? await link(opened.source_storage_key, 60) : null,
        final_url: finalUrl };
    }
    let result;
    if (action === 'recipient_decline') result = await rpc('esign_recipient_decline', { p_token: token, p_reason: reason, p_ip_address: ip, p_user_agent: agent });
    else {
      if (!consent) return { outcome: 'consent_required' };
      // Check the real image and field fit BEFORE signatures are committed, not after completion.
      const candidate = { ...row, esign_fields: row.esign_fields.map((f: any) => f.recipient_id === tok.recipient_id ? { ...f, value: f.type === 'date_signed' ? new Date().toISOString().slice(0, 10) : values[f.id] ?? null } : f) };
      await buildSignedPdf(await document(row.source_storage_key), candidate, false);
      result = await rpc('esign_recipient_sign', { p_token: token, p_values: values, p_consent_text: ESIGN_CONSENT, p_ip_address: ip, p_user_agent: agent });
    }
    if (['completed', 'signed', 'already_signed', 'declined'].includes(result.outcome)) {
      try { await reconcile(tok.request_id); } catch (e) { console.error('esign completion awaiting recovery', e instanceof Error ? e.message : 'error'); }
    }
    return { outcome: result.outcome, status: result.status, fields: result.fields };
  }
  async function voidRequest(userId: string, orgId: string, id: string, reason: string) {
    const result = await rpc('esign_void', { p_user_id: userId, p_org_id: orgId, p_request_id: id, p_reason: reason });
    if (result.outcome === 'voided') await reconcile(id).catch(() => undefined);
    return result;
  }
  async function recover() {
    await rpc('esign_expire_due', { p_limit: 100 });
    const { data: settings, error: settingsError } = await db.from('esign_settings').select('org_id').eq('enabled', true);
    if (settingsError) throw settingsError;
    const orgs = (settings ?? []).map(s => s.org_id); if (!orgs.length) return { checked: 0, errors: 0 };
    // Bounded batch, unfinished work first. Finished dispatches do not need perpetual replay.
    const { data: rows, error } = await db.from('esign_requests').select('id').in('org_id', orgs).neq('status', 'draft').order('updated_at', { ascending: false }).limit(100);
    if (error) throw error; let errors = 0;
    for (const row of rows ?? []) { try { await reconcile(row.id); } catch (e) { errors++; console.error('esign recovery pending', e instanceof Error ? e.message : 'error'); } }
    return { checked: rows?.length ?? 0, errors };
  }
  const OPEN = ['sent', 'partially_signed'];
  /** Each recipient with their private signing link while it is their turn. Only for the owning organization. */
  async function recipients(orgId: string, id: string): Promise<{ outcome: string; status?: string; recipients?: any[] }> {
    const row = await load(id).catch(() => null);
    if (!row || row.org_id !== orgId) return { outcome: 'not_found' };
    const { data: tokens, error } = await db.from('esign_recipient_tokens').select('recipient_id, token').eq('request_id', id).is('revoked_at', null);
    if (error) throw error;
    const open = OPEN.includes(row.status);
    return { outcome: 'ok', status: row.status, recipients: [...row.esign_recipients].sort((a: any, b: any) => a.sign_order - b.sign_order).map((r: any) => {
      const token = tokens?.find(t => t.recipient_id === r.id)?.token;
      const turn = open && ['sent', 'viewed'].includes(r.status) && !!token;
      return { id: r.id, name: r.name, email: r.email, sign_order: r.sign_order, status: r.status, viewed_at: r.viewed_at, signed_at: r.signed_at,
        declined_at: r.declined_at, signing_url: turn ? `${site()}/esign/sign/${token}` : null };
    }) };
  }
  /** Sends the invitation again to people who have not signed yet. At most 5 emails per person, at least 10 minutes apart. */
  async function remind(orgId: string, id: string, recipientId: string | null, by: string) {
    const row = await load(id).catch(() => null);
    if (!row || row.org_id !== orgId) return { outcome: 'not_found' };
    if (!OPEN.includes(row.status)) return { outcome: 'not_open', status: row.status };
    const waiting = row.esign_recipients.filter((r: any) => ['sent', 'viewed'].includes(r.status) && (!recipientId || r.id === recipientId));
    if (!waiting.length) return { outcome: 'nothing_to_send', status: row.status };
    const { data: sentBefore, error } = await db.from('esign_email_dispatches').select('recipient_id, updated_at').eq('request_id', id).in('kind', ['invitation', 'reminder']);
    if (error) throw error;
    const results: { recipient_id: string; email: string; outcome: string }[] = [];
    for (const r of waiting) {
      const mine = (sentBefore ?? []).filter(d => d.recipient_id === r.id);
      let outcome: string;
      if (mine.length >= 5) outcome = 'limit_reached';
      else if (mine.some(d => Date.parse(d.updated_at) > Date.now() - 10 * 60_000)) outcome = 'too_soon';
      else {
        const { data: token } = await db.from('esign_recipient_tokens').select('token').eq('recipient_id', r.id).is('revoked_at', null).maybeSingle();
        if (!token) outcome = 'link_unavailable';
        else {
          try { outcome = await email(row, r.email, r.name, 'invitation', r.id, `${site()}/esign/sign/${token.token}`, mine.length) === 'suppressed' ? 'email_blocked' : 'sent'; }
          catch { outcome = 'failed'; }
          if (outcome === 'sent') await db.from('esign_events').insert({ request_id: id, org_id: orgId, recipient_id: r.id, event_type: 'reminder_sent', metadata: { by } });
        }
      }
      results.push({ recipient_id: r.id, email: r.email, outcome });
    }
    return { outcome: 'done', results };
  }
  return { send, guest, voidRequest, recover, reconcile, link, load, document, recipients, remind };
}
