// Signature requests over the public API: upload a PDF, add recipients and fields, send, track, download, cancel.
// Every route acts only inside the API key's own organization and reuses the dashboard's signing engine.
import { createClient } from "npm:@supabase/supabase-js@2";
import { createSignatureService } from "../_shared/esign/service.ts";
import { createTemplateStore } from "../_shared/esign/templates.ts";
import { inspectPdf } from "../_shared/esign/pdf.ts";
import { hashPdf } from "../_shared/esign/signed-pdf.ts";
import { ESIGN_BUCKET, ESIGN_COST, ESIGN_MAX_BYTES } from "../_shared/esign/policy.ts";
import { idempotentId, readFields, readRecipients } from "../_shared/esign/api-rules.ts";

const RATE_PER_MINUTE = 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PDF_ERRORS: Record<string, string> = {
  not_pdf: "The file is not a PDF.", protected: "The PDF is password-protected. Remove the password and upload it again.",
  corrupt: "The PDF could not be read. It may be damaged.", too_many_pages: "The PDF has more than 200 pages.",
};
const OUTCOMES: Record<string, [number, string]> = {
  forbidden: [403, "This API key's account can't use signature requests."],
  no_wallet: [403, "This API key's account can't use signature requests."],
  disabled: [403, "Signature requests are not switched on for this account yet."],
  locked: [409, "This request has already been sent and can't be changed."],
  draft_limit: [409, "This account has 25 unfinished drafts. Send or delete one before starting another."],
  invalid: [400, "Some details couldn't be saved."],
  incomplete: [400, "Add a PDF, at least one recipient, and a required signature field for each recipient before sending."],
  insufficient_credits: [402, `Sending needs ${ESIGN_COST} credits. Add credits at rentalwaivers.com.`],
  outstanding_limit: [429, "This account already has 50 requests awaiting signature."],
  rate_limited: [429, "Sending limit reached (20 per hour, 100 per day). Try again later."],
  email_suppressed: [409, "A recipient has blocked or bounced emails from this service. Use another address."],
  not_found: [404, "Signature request not found."],
};

// deno-lint-ignore no-explicit-any
let db: any = null;
const client = () => db ??= createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });

export async function handleSignatureApi(req: Request, path: string, url: URL, key: { id: string; org_id: string; created_by: string | null }, cors: Record<string, string>): Promise<Response> {
  const d = client(), orgId = key.org_id;
  const service = createSignatureService(d as any), templates = createTemplateStore(d as any);
  const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store", ...extra } });
  const fail = (status: number, error: string, code: string, extra: Record<string, unknown> = {}, headers: Record<string, string> = {}) => json({ error, code, ...extra }, status, headers);
  const outcome = (code: string, extra: Record<string, unknown> = {}) => { const [status, error] = OUTCOMES[code] ?? [500, "Something went wrong. Nothing was charged."]; return fail(status, error, code, extra); };
  const rpc = async (name: string, args: Record<string, unknown>) => { const { data, error } = await d.rpc(name, args); if (error) throw error; return data as any; };

  // Per-key request limit, counted in the database so it holds across servers.
  const { data: used } = await d.rpc("bump_rate_limit", { p_scope: "api_signature", p_key: key.id });
  if (typeof used === "number" && used > RATE_PER_MINUTE) {
    return fail(429, `Rate limit of ${RATE_PER_MINUTE} requests per minute reached.`, "rate_limited", {}, { "Retry-After": String(60 - new Date().getSeconds()) });
  }
  const { data: setting } = await d.from("esign_settings").select("enabled").eq("org_id", orgId).maybeSingle();
  if (setting?.enabled !== true) return outcome("disabled");

  // Actions are recorded against the person who created the key, or an administrator if they have left.
  let userId: string | null = null;
  if (key.created_by) {
    const { data } = await d.from("profiles").select("user_id").eq("user_id", key.created_by).eq("org_id", orgId).maybeSingle();
    userId = (data as any)?.user_id ?? null;
  }
  if (!userId) {
    const { data } = await d.from("user_roles").select("user_id").eq("org_id", orgId).eq("role", "admin").limit(1).maybeSingle();
    userId = (data as any)?.user_id ?? null;
  }
  if (!userId) return outcome("forbidden");

  const load = async (id: string) => { const row = UUID.test(id) ? await service.load(id).catch(() => null) : null; return row && row.org_id === orgId ? row : null; };
  const credits = async () => Number(((await d.from("wallets").select("credits").eq("org_id", orgId).maybeSingle()).data as any)?.credits ?? 0);
  async function show(row: any) {
    const people = await service.recipients(orgId, row.id);
    const { data: mail } = await d.from("esign_email_dispatches").select("message_id, kind, status, recipient_id, updated_at").eq("request_id", row.id);
    const ids = (mail ?? []).map((m: any) => m.message_id);
    const logs = ids.length ? (await d.from("email_send_log").select("message_id, status, created_at").in("message_id", ids).order("created_at", { ascending: false })).data ?? [] : [];
    return {
      id: row.id, status: row.status, title: row.title, message: row.message, signing_order: row.signing_order, expires_in_days: row.expires_in_days,
      page_count: row.page_count, pages: (row.pages ?? []).map((p: any, i: number) => ({ page: i + 1, width: p.width, height: p.height, rotation: p.rotation })),
      created_at: row.created_at, sent_at: row.sent_at, expires_at: row.expires_at, completed_at: row.completed_at, closed_at: row.closed_at, close_reason: row.close_reason,
      credits_held: row.credits_held, credits_charged: row.credits_charged,
      recipients: (people.recipients ?? []).map((r: any) => ({ ...r, decline_reason: row.esign_recipients.find((x: any) => x.id === r.id)?.decline_reason ?? null })),
      fields: (row.esign_fields ?? []).map((f: any) => ({ id: f.id, recipient_id: f.recipient_id, page: f.page, type: f.type, x: f.x, y: f.y, width: f.w, height: f.h, required: f.required, label: f.label, completed: f.value != null })),
      emails: (mail ?? []).map((m: any) => ({ kind: m.kind, recipient_id: m.recipient_id, status: (logs as any[]).find((l) => l.message_id === m.message_id)?.status ?? m.status, updated_at: m.updated_at })),
      signed_document_ready: row.status === "completed" && !!row.final_storage_key,
    };
  }
  /** Applies title, message, order, expiry, recipients and fields to a draft. Returns a Response only on failure. */
  async function configure(row: any, body: any): Promise<Response | null> {
    const data: Record<string, unknown> = {};
    if (body.title !== undefined) { const t = String(body.title).trim(); if (!t || t.length > 200) return fail(400, "title must be 1 to 200 characters", "invalid"); data.title = t; }
    if (body.message !== undefined) { const m = String(body.message ?? ""); if (m.length > 2000) return fail(400, "message can be up to 2000 characters", "invalid"); data.message = m; }
    if (body.signing_order !== undefined) { if (!["parallel", "sequential"].includes(body.signing_order)) return fail(400, "signing_order must be parallel or sequential", "invalid"); data.signing_order = body.signing_order; }
    if (body.expires_in_days !== undefined) { const n = Number(body.expires_in_days); if (!Number.isInteger(n) || n < 1 || n > 90) return fail(400, "expires_in_days must be a whole number from 1 to 90", "invalid"); data.expires_in_days = n; }
    if (body.recipients !== undefined || body.fields !== undefined) {
      const existing = [...row.esign_recipients].sort((a: any, b: any) => a.sign_order - b.sign_order).map((r: any) => ({ id: r.id, name: r.name, email: r.email }));
      const people = body.recipients !== undefined ? readRecipients(body.recipients, existing) : { recipients: existing, problems: existing.length ? [] : ["add recipients before fields"] };
      if (people.problems.length) return fail(400, "Some recipient details are not valid.", "invalid", { details: people.problems });
      let fields: unknown[];
      if (body.fields !== undefined) {
        const read = readFields(body.fields, people.recipients, row.pages ?? []);
        if (read.problems.length) return fail(400, "Some fields are not valid.", "invalid", { details: read.problems });
        fields = read.fields;
      } else {
        // Recipients changed but fields were not sent: keep fields of people who are still on the request.
        fields = (row.esign_fields ?? []).filter((f: any) => people.recipients.some((r) => r.id === f.recipient_id))
          .map((f: any) => ({ id: f.id, recipient_id: f.recipient_id, page: f.page, type: f.type, x: f.x, y: f.y, w: f.w, h: f.h, required: f.required, label: f.label ?? "" }));
      }
      data.recipients = people.recipients; data.fields = fields;
    }
    if (!Object.keys(data).length) return null;
    const saved = await rpc("esign_save_draft", { p_user_id: userId, p_org_id: orgId, p_request_id: row.id, p_data: data });
    return saved.outcome === "saved" ? null : outcome(saved.outcome, saved.reason ? { details: [saved.reason] } : {});
  }
  const body = async () => { try { const b = await req.json(); return b && typeof b === "object" ? b : {}; } catch { return {}; } };

  const parts = path.split("/").filter(Boolean);            // ["signature-requests", id?, action?]
  const root = parts[0], id = parts[1], action = parts[2], method = req.method;

  // ---- Templates ----
  if (root === "signature-templates") {
    if (method === "GET" && !id) return json({ templates: await templates.list(orgId) });
    if (method === "DELETE" && id && !action) return (await templates.remove(orgId, id)) ? json({ deleted: true }) : fail(404, "Template not found.", "not_found");
    return fail(404, "Not found", "not_found");
  }

  // ---- List ----
  if (method === "GET" && !id) {
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit")) || 25));
    const offset = Math.max(0, Number(url.searchParams.get("offset")) || 0);
    let q = d.from("esign_requests").select("id, status, title, page_count, created_at, sent_at, expires_at, completed_at, closed_at, esign_recipients(id, name, email, sign_order, status, signed_at)")
      .eq("org_id", orgId).order("created_at", { ascending: false }).range(offset, offset + limit - 1);
    const status = url.searchParams.get("status");
    if (status) q = q.eq("status", status);
    const { data, error } = await q;
    if (error) throw error;
    return json({ signature_requests: (data ?? []).map((r: any) => ({ ...r, recipients: r.esign_recipients, esign_recipients: undefined })), limit, offset });
  }

  // ---- Create: upload a PDF (or start from a saved template) ----
  if (method === "POST" && !id) {
    const type = (req.headers.get("content-type") ?? "").toLowerCase();
    if (Number(req.headers.get("content-length") ?? 0) > ESIGN_MAX_BYTES * 1.4) return fail(413, "The PDF is larger than 25 MB.", "too_large");
    const idem = (req.headers.get("idempotency-key") ?? "").trim();
    if (idem.length > 200) return fail(400, "Idempotency-Key can be up to 200 characters", "invalid");
    const requestId = idem ? await idempotentId(orgId, idem) : crypto.randomUUID();
    // A repeated call with the same Idempotency-Key returns the request it already made.
    const prior = idem ? await load(requestId) : null;
    if (prior && (prior.status !== "draft" || prior.source_storage_key)) return json(await show(prior), 200, { "Idempotent-Replayed": "true" });

    let bytes: Uint8Array | null = null, extra: any = {};
    if (type.startsWith("multipart/form-data")) {
      const form = await req.formData().catch(() => null);
      const file = form?.get("file");
      if (!(file instanceof File)) return fail(400, "Send the PDF in a form field named file.", "invalid");
      bytes = new Uint8Array(await file.arrayBuffer());
      extra = { title: form?.get("title") ? String(form.get("title")) : file.name.replace(/\.pdf$/i, "") };
      const more = form?.get("data");
      if (typeof more === "string" && more) { try { extra = { ...extra, ...JSON.parse(more) }; } catch { return fail(400, "The data field must be JSON.", "invalid"); } }
    } else if (type.startsWith("application/pdf") || type.startsWith("application/octet-stream")) {
      bytes = new Uint8Array(await req.arrayBuffer());
      extra = { title: url.searchParams.get("title") ?? undefined };
    } else {
      extra = await body();
      if (typeof extra.file_base64 === "string") {
        try { bytes = Uint8Array.from(atob(extra.file_base64.replace(/^data:application\/pdf;base64,/, "").replace(/\s/g, "")), (c) => c.charCodeAt(0)); }
        catch { return fail(400, "file_base64 is not valid base64.", "invalid"); }
      } else if (!extra.template_id) return fail(400, "Send a PDF (multipart field file, a raw application/pdf body, or file_base64) or a template_id.", "invalid");
    }

    let source: Record<string, unknown>, title = String(extra.title ?? "").trim().slice(0, 200), template: any = null;
    if (bytes) {
      if (bytes.byteLength === 0) return fail(400, PDF_ERRORS.corrupt, "corrupt");
      if (bytes.byteLength > ESIGN_MAX_BYTES) return fail(413, "The PDF is larger than 25 MB.", "too_large");
      let pages;
      try { pages = await inspectPdf(bytes); } catch (err) { const code = (err as { code?: string }).code ?? "corrupt"; return fail(400, PDF_ERRORS[code] ?? PDF_ERRORS.corrupt, code); }
      const hash = await hashPdf(bytes);
      const storageKey = `${orgId}/${requestId}/source-${hash}.pdf`;
      const stored = await d.storage.from(ESIGN_BUCKET).upload(storageKey, bytes, { contentType: "application/pdf", upsert: false });
      if (stored.error && !/exist|duplicate|409/i.test(`${stored.error.message}${(stored.error as any).statusCode ?? ""}`)) throw stored.error;
      source = { storage_key: storageKey, sha256: hash, size: bytes.byteLength, pages };
    } else {
      const made = await templates.instantiate(orgId, String(extra.template_id), requestId);
      if (!made) return fail(404, "Template not found.", "not_found");
      template = made.template; source = made.source; title ||= template.name;
    }
    const saved = await rpc("esign_save_draft", { p_user_id: userId, p_org_id: orgId, p_request_id: requestId, p_data: {
      title: title || "Untitled document", source,
      ...(template ? { signing_order: template.signing_order, message: template.message ?? "", expires_in_days: template.expires_in_days } : {}) } });
    if (saved.outcome !== "saved") {
      if (!prior) await d.storage.from(ESIGN_BUCKET).remove([String(source.storage_key)]).catch(() => undefined);
      return outcome(saved.outcome);
    }
    let row = await load(requestId);
    // A template brings its field layout: the caller only supplies the people, in the template's signer order.
    if (template && extra.fields === undefined && Array.isArray(extra.recipients)) {
      if (extra.recipients.length !== template.signers) return fail(400, `This template needs exactly ${template.signers} recipient(s), in signing order.`, "invalid", { id: requestId });
      extra.fields = template.fields.map((f: any) => ({ recipient: f.signer, page: f.page, type: f.type, x: f.x, y: f.y, width: f.w, height: f.h, required: f.required, label: f.label ?? "" }));
    }
    const { title: _t, file_base64: _f, template_id: _tid, ...settings } = extra;
    const problem = await configure(row, settings);
    if (problem) return problem;
    row = await load(requestId);
    return json(await show(row), 201);
  }

  const row = id ? await load(id) : null;
  if (!row) return outcome("not_found");

  if (method === "GET" && !action) return json(await show(row));

  if ((method === "PUT" || method === "PATCH") && !action) {
    if (row.status !== "draft") return outcome("locked");
    const problem = await configure(row, await body());
    return problem ?? json(await show(await load(row.id)));
  }

  if (method === "DELETE" && !action) {
    if (row.status !== "draft") return fail(409, "Only drafts can be deleted. Use POST /signature-requests/{id}/cancel for a sent request.", "locked");
    const gone = await rpc("esign_delete_draft", { p_user_id: userId, p_org_id: orgId, p_request_id: row.id });
    if (gone.outcome !== "deleted") return outcome(gone.outcome);
    if (gone.storage_key) await d.storage.from(ESIGN_BUCKET).remove([gone.storage_key]).catch(() => undefined);
    return json({ id: row.id, deleted: true });
  }

  if (method === "POST" && action === "send") {
    const options = await body();
    const result = await service.send(userId, orgId, row.id);
    if (!["sent", "duplicate"].includes(result.outcome)) return outcome(result.outcome, result.outcome === "insufficient_credits" ? { credits_remaining: await credits() } : {});
    const sent = await load(row.id);
    let savedTemplate: unknown = undefined;
    if (options.save_as_template === true) savedTemplate = (await templates.save(sent, String(options.template_name ?? ""))).template ?? null;
    return json({ ...(await show(sent)), already_sent: result.outcome === "duplicate", email_pending: result.email_pending === true,
      credits_remaining: await credits(), ...(savedTemplate !== undefined ? { template: savedTemplate } : {}) });
  }

  if (method === "POST" && action === "cancel") {
    const options = await body();
    if (row.status === "draft") return fail(409, "This request was never sent. Delete the draft with DELETE /signature-requests/{id}.", "not_sent");
    const result = await service.voidRequest(userId, orgId, row.id, String(options.reason ?? "Cancelled through the API").slice(0, 500));
    const now = await load(row.id);
    if (result.outcome === "voided" || now.status === "voided") return json({ ...(await show(now)), credits_returned: result.outcome === "voided" ? row.credits_held : 0, credits_remaining: await credits() });
    return fail(409, `This request is already ${now.status} and can't be cancelled.`, "not_open", { status: now.status });
  }

  if (method === "POST" && action === "remind") {
    const options = await body();
    if (options.recipient_id !== undefined && !UUID.test(String(options.recipient_id))) return fail(400, "recipient_id must be a recipient's id", "invalid");
    const result = await service.remind(orgId, row.id, options.recipient_id ?? null, `api-key:${key.id}`);
    if (result.outcome !== "done") return fail(409, "Nobody is waiting to sign this request.", result.outcome, { status: row.status });
    return json({ id: row.id, reminders: result.results });
  }

  if (method === "POST" && action === "template") {
    const options = await body();
    const result = await templates.save(row, String(options.name ?? ""));
    if (result.outcome === "template_limit") return fail(409, "This account has 50 saved templates. Delete one first.", "template_limit");
    if (result.outcome !== "saved") return fail(400, "Add a PDF and recipients before saving a template.", "incomplete");
    return json(result.template, 201);
  }

  if (method === "GET" && action === "document") {
    const original = url.searchParams.get("version") === "original";
    let current = row;
    if (!original) {
      if (current.status !== "completed") return fail(409, "The signed PDF exists only after every recipient has signed. Use ?version=original for the uploaded file.", "not_completed", { status: current.status });
      if (!current.final_storage_key) { await service.reconcile(current.id).catch(() => undefined); current = await load(current.id); }
      if (!current.final_storage_key) return fail(409, "The signed PDF is being prepared. Try again shortly.", "not_ready", {}, { "Retry-After": "10" });
    }
    const storageKey = original ? current.source_storage_key : current.final_storage_key;
    if (!storageKey) return fail(404, "This request has no document yet.", "not_found");
    const link = await service.link(storageKey, 300);
    if (url.searchParams.get("redirect") === "1" || (req.headers.get("accept") ?? "").includes("application/pdf")) return new Response(null, { status: 302, headers: { ...cors, Location: link, "Cache-Control": "no-store" } });
    return json({ id: current.id, version: original ? "original" : "signed", download_url: link, expires_in_seconds: 300,
      sha256: original ? current.source_sha256 : current.final_sha256, size_bytes: Number(original ? current.source_size : current.final_size),
      includes_completion_certificate: !original });
  }

  if (method === "GET" && action === "audit") {
    const { data: events, error } = await d.from("esign_events").select("event_type, recipient_id, metadata, ip_address, user_agent, created_at").eq("request_id", row.id).order("created_at", { ascending: true });
    if (error) throw error;
    return json({
      id: row.id, title: row.title, status: row.status, sent_at: row.sent_at, completed_at: row.completed_at, closed_at: row.closed_at, close_reason: row.close_reason,
      original_document_sha256: row.source_sha256, signed_document_sha256: row.final_sha256 ?? null,
      recipients: [...row.esign_recipients].sort((a: any, b: any) => a.sign_order - b.sign_order).map((r: any) => ({ id: r.id, name: r.name, email: r.email, status: r.status,
        viewed_at: r.viewed_at, signed_at: r.signed_at, declined_at: r.declined_at, decline_reason: r.decline_reason, consent_text: r.consent_text, ip_address: r.ip_address, user_agent: r.user_agent })),
      events: events ?? [],
      certificate: "The completion certificate is the final page of the signed PDF (GET /signature-requests/{id}/document).",
    });
  }

  return fail(404, "Not found", "not_found");
}
