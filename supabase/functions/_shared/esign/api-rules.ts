import { ESIGN_FIELD_TYPES, ESIGN_MAX_FIELDS, ESIGN_MAX_RECIPIENTS, type EsignFieldType, type EsignPage } from './policy.ts';

// Pure rules for the public signature-request API: turning what a caller sends into the shapes the signing engine stores.
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const ALIAS: Record<string, EsignFieldType> = { date: 'date_signed', date_signed: 'date_signed', name: 'full_name', full_name: 'full_name',
  initial: 'initials', initials: 'initials', signature: 'signature', text: 'text', checkbox: 'checkbox' };
// Default box sizes in PDF points when a caller gives only a position.
const SIZE: Record<EsignFieldType, [number, number]> = { signature: [180, 44], initials: [70, 40], date_signed: [110, 24], full_name: [170, 24], text: [170, 24], checkbox: [16, 16] };

/** The same key from the same account always names the same request, so a retried call can never create a second one. */
export async function idempotentId(orgId: string, key: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${orgId}:${key}`)));
  const h = Array.from(digest.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('').split('');
  h[12] = '4'; h[16] = '8';
  const s = h.join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

export interface ApiRecipient { id: string; name: string; email: string }
export function readRecipients(input: unknown, existing: ApiRecipient[], newId: () => string = () => crypto.randomUUID()): { recipients: ApiRecipient[]; problems: string[] } {
  const problems: string[] = [];
  if (!Array.isArray(input) || input.length < 1) return { recipients: [], problems: ['recipients must be a list with at least one person'] };
  if (input.length > ESIGN_MAX_RECIPIENTS) problems.push(`a request can have at most ${ESIGN_MAX_RECIPIENTS} recipients`);
  const recipients = input.slice(0, ESIGN_MAX_RECIPIENTS).map((raw: any, i: number) => {
    const name = String(raw?.name ?? '').trim(), email = String(raw?.email ?? '').trim().toLowerCase();
    if (!name || name.length > 120) problems.push(`recipients[${i}].name is required (up to 120 characters)`);
    if (!EMAIL.test(email) || email.length > 254) problems.push(`recipients[${i}].email must be a valid email address`);
    return { id: existing.find((e) => e.email === email)?.id ?? newId(), name, email };
  });
  if (new Set(recipients.map((r) => r.email)).size !== recipients.length) problems.push('each recipient needs a different email address');
  return { recipients, problems };
}

export interface ApiField { id: string; recipient_id: string; page: number; type: EsignFieldType; x: number; y: number; w: number; h: number; required: boolean; label: string }
/** Positions are fractions (0 to 1) of the page as displayed, measured from its top-left corner. Width and height are optional. */
export function readFields(input: unknown, recipients: ApiRecipient[], pages: EsignPage[], newId: () => string = () => crypto.randomUUID()): { fields: ApiField[]; problems: string[] } {
  const problems: string[] = [];
  if (!Array.isArray(input)) return { fields: [], problems: ['fields must be a list'] };
  if (input.length > ESIGN_MAX_FIELDS) problems.push(`a request can have at most ${ESIGN_MAX_FIELDS} fields`);
  const fields: ApiField[] = [];
  input.slice(0, ESIGN_MAX_FIELDS).forEach((raw: any, i: number) => {
    const at = `fields[${i}]`;
    const type = ALIAS[String(raw?.type ?? '').toLowerCase()];
    if (!type) return void problems.push(`${at}.type must be one of: ${ESIGN_FIELD_TYPES.join(', ')} (date and name are accepted too)`);
    const page = Number(raw?.page);
    const dim = Number.isInteger(page) ? pages[page - 1] : undefined;
    if (!dim) return void problems.push(`${at}.page must be a page number from 1 to ${pages.length}`);
    const who = raw?.recipient ?? raw?.signer ?? raw?.recipient_email ?? raw?.recipient_id ?? (recipients.length === 1 ? 1 : undefined);
    const recipient = typeof who === 'number' ? recipients[who - 1]
      : recipients.find((r) => r.id === who || r.email === String(who ?? '').trim().toLowerCase());
    if (!recipient) return void problems.push(`${at}.recipient must be a recipient's position (1 to ${recipients.length}), email or id`);
    const pw = dim.rotation % 180 === 0 ? dim.width : dim.height, ph = dim.rotation % 180 === 0 ? dim.height : dim.width;
    const x = Number(raw?.x), y = Number(raw?.y);
    const w = Number(raw?.width ?? raw?.w ?? SIZE[type][0] / pw), h = Number(raw?.height ?? raw?.h ?? SIZE[type][1] / ph);
    if (![x, y, w, h].every(Number.isFinite) || x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > 1.0001 || y + h > 1.0001) {
      return void problems.push(`${at} must fit on the page: x, y, width and height are fractions from 0 to 1 measured from the top-left corner, with x + width <= 1 and y + height <= 1`);
    }
    fields.push({ id: newId(), recipient_id: recipient.id, page, type, x, y, w: Math.min(w, 1 - x), h: Math.min(h, 1 - y),
      required: raw?.required === undefined ? type !== 'checkbox' : raw.required === true, label: String(raw?.label ?? '').trim().slice(0, 80) });
  });
  for (const r of recipients) {
    if (!fields.some((f) => f.recipient_id === r.id && f.type === 'signature' && f.required)) problems.push(`${r.email || 'each recipient'} needs at least one required signature field`);
  }
  return { fields, problems };
}
