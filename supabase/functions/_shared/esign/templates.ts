import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { ESIGN_BUCKET } from './policy.ts';
import { STARTER_TEMPLATE_ID, STARTER_TEMPLATE_NAME, starterFields, starterPdf, starterSummary } from './starter.ts';

// Reusable layouts live beside the organization's signing files in the private bucket: a copy of the PDF and one
// small description file per template. Nothing here is reachable without the server.
export const ESIGN_MAX_TEMPLATES = 50;
export interface EsignTemplate {
  id: string; name: string; created_at: string;
  source: { sha256: string; size: number; pages: { width: number; height: number; rotation: number }[] };
  signing_order: 'parallel' | 'sequential'; message: string | null; expires_in_days: number;
  signers: number;
  fields: { signer: number; page: number; type: string; x: number; y: number; w: number; h: number; required: boolean; label: string | null }[];
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const dir = (org: string) => `${org}/templates`;
const exists = (error: unknown) => /exist|duplicate|409/i.test(String((error as any)?.message ?? '') + String((error as any)?.statusCode ?? ''));

export function createTemplateStore(db: SupabaseClient) {
  const bucket = () => db.storage.from(ESIGN_BUCKET);
  async function read(org: string, id: string): Promise<EsignTemplate | null> {
    if (!UUID.test(id)) return null;
    const { data, error } = await bucket().download(`${dir(org)}/${id}.json`);
    if (error || !data) return null;
    try { return JSON.parse(await data.text()) as EsignTemplate; } catch { return null; }
  }
  async function list(org: string) {
    const { data, error } = await bucket().list(dir(org), { limit: 200 });
    if (error) throw error;
    const ids = (data ?? []).filter(f => f.name.endsWith('.json')).map(f => f.name.slice(0, -5));
    const all = (await Promise.all(ids.map(id => read(org, id)))).filter((t): t is EsignTemplate => !!t);
    const saved = all.sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map(t => ({ id: t.id, name: t.name, created_at: t.created_at, page_count: t.source.pages.length, signers: t.signers, field_count: t.fields.length, builtin: false }));
    return [...saved, starterSummary()];
  }
  /** One template per request (same id), so saving twice never makes a second copy. */
  async function save(row: any, name: string): Promise<{ outcome: string; template?: { id: string; name: string } }> {
    if (!row.source_storage_key || !row.esign_recipients?.length) return { outcome: 'incomplete' };
    const org = row.org_id as string;
    const current = await read(org, row.id);
    if (!current) {
      const { data } = await bucket().list(dir(org), { limit: 200 });
      if ((data ?? []).filter(f => f.name.endsWith('.json')).length >= ESIGN_MAX_TEMPLATES) return { outcome: 'template_limit' };
      const copied = await bucket().copy(row.source_storage_key, `${dir(org)}/${row.id}.pdf`);
      if (copied.error && !exists(copied.error)) throw copied.error;
    }
    const people = [...row.esign_recipients].sort((a: any, b: any) => a.sign_order - b.sign_order);
    const template: EsignTemplate = {
      id: row.id, name: name.trim().slice(0, 200) || row.title, created_at: current?.created_at ?? new Date().toISOString(),
      source: { sha256: row.source_sha256, size: Number(row.source_size), pages: row.pages },
      signing_order: row.signing_order, message: row.message ?? null, expires_in_days: row.expires_in_days, signers: people.length,
      fields: (row.esign_fields ?? []).map((f: any) => ({ signer: people.findIndex((p: any) => p.id === f.recipient_id) + 1, page: f.page, type: f.type,
        x: f.x, y: f.y, w: f.w, h: f.h, required: f.required, label: f.label ?? null })).filter((f: any) => f.signer > 0),
    };
    const { error } = await bucket().upload(`${dir(org)}/${row.id}.json`, new Blob([JSON.stringify(template)], { type: 'application/json' }), { contentType: 'application/json', upsert: true });
    if (error) throw error;
    return { outcome: 'saved', template: { id: template.id, name: template.name } };
  }
  async function remove(org: string, id: string): Promise<boolean> {
    if (id === STARTER_TEMPLATE_ID || !UUID.test(id) || !await read(org, id)) return false;
    const { error } = await bucket().remove([`${dir(org)}/${id}.json`, `${dir(org)}/${id}.pdf`]);
    if (error) throw error;
    return true;
  }
  /** Copies the template's PDF into a new request's own folder and returns what the draft needs. */
  async function instantiate(org: string, id: string, requestId: string) {
    if (id === STARTER_TEMPLATE_ID) {
      // The ready-made page is drawn fresh into the new request's own folder; nothing is shared between accounts.
      const bytes = await starterPdf();
      const sha256 = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(b => b.toString(16).padStart(2, '0')).join('');
      const pages = [{ width: 612, height: 792, rotation: 0 }];
      const key = `${org}/${requestId}/source-${sha256}.pdf`;
      const up = await bucket().upload(key, new Blob([bytes], { type: 'application/pdf' }), { contentType: 'application/pdf', upsert: false });
      if (up.error && !exists(up.error)) throw up.error;
      const template: EsignTemplate = { id, name: STARTER_TEMPLATE_NAME, created_at: starterSummary().created_at, source: { sha256, size: bytes.length, pages },
        signing_order: 'parallel', message: null, expires_in_days: 14, signers: 1, fields: starterFields() };
      return { template, source: { storage_key: key, sha256, size: bytes.length, pages } };
    }
    const template = await read(org, id);
    if (!template) return null;
    const key = `${org}/${requestId}/source-${template.source.sha256}.pdf`;
    const copied = await bucket().copy(`${dir(org)}/${id}.pdf`, key);
    if (copied.error && !exists(copied.error)) throw copied.error;
    return { template, source: { storage_key: key, sha256: template.source.sha256, size: template.source.size, pages: template.source.pages } };
  }
  return { read, list, save, remove, instantiate };
}
