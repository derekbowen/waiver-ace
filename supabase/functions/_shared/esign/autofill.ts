import type { EsignFieldType, EsignPage } from './policy.ts';

/** A piece of text or a blank line on a page, measured by the browser. Box is a fraction of the displayed page from its top-left. */
export interface Segment { id: number; kind: 'text' | 'blank' | 'box'; text: string; x: number; y: number; w: number; h: number }
export interface PageSegments { page: number; segments: Segment[] }
export interface Pick { segment_id: number; placement: 'on' | 'right_of' | 'left_of' | 'above'; type: EsignFieldType; signer: number; label: string }
export interface PlannedField { id: string; recipient_id: string; page: number; type: EsignFieldType; x: number; y: number; w: number; h: number; required: boolean; label: string }

export const AUTOFILL_MAX_SEGMENTS = 3000;
export const AUTOFILL_INSTRUCTIONS = `You prepare PDF documents for electronic signature. You receive the text of each page as numbered segments with positions (fractions of the page: x and y of the top-left corner, w and h).
Segment kinds: "text" is printed wording, "blank" is a run of underscores or dots meant to be filled in, "box" is an empty checkbox symbol.
Find every place a SIGNER must fill in: signatures, initials, dates, printed names, checkboxes to tick, and short blanks (address, phone, vehicle, amounts) that the signer completes.
For each place return one item:
- segment_id: the segment the field attaches to.
- placement: "on" when the field covers a blank or box segment; "right_of" when the blank space follows a label such as "Signature:" with no blank segment after it; "above" when a label such as "Signature" sits under a line; "left_of" for a checkbox placed before its wording.
- type: signature, initials, date_signed, full_name, text or checkbox. Use date_signed only for the date of signing next to a signature; other dates are text.
- signer: which signer fills it, from 1 to the number of signers given. Use the wording (renter, guest, customer, tenant, lessee = signer 1 unless the signer list says otherwise; owner, company, lessor, staff, witness = a later signer when one exists, otherwise skip that field).
- label: a short name for the field, at most 40 characters, such as "Renter signature" or "Phone number".
Rules: prefer a blank segment over its label when both exist. Never place two fields on the same segment. Skip blanks the business fills in before sending (prices, dates of rental) only when the wording clearly says the company completes them. Every signer needs at least one signature field when the document has a signature place for them. Do not invent places that are not in the document.`;
export const AUTOFILL_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['fields'],
  properties: { fields: { type: 'array', items: {
    type: 'object', additionalProperties: false, required: ['segment_id', 'placement', 'type', 'signer', 'label'],
    properties: {
      segment_id: { type: 'integer' }, placement: { type: 'string', enum: ['on', 'right_of', 'left_of', 'above'] },
      type: { type: 'string', enum: ['signature', 'initials', 'date_signed', 'full_name', 'text', 'checkbox'] },
      signer: { type: 'integer' }, label: { type: 'string' },
    } } } },
} as const;

export function autofillPrompt(pages: PageSegments[], signers: { name: string }[], title: string): string {
  const lines = [`Document: ${title}`, `Signers (${signers.length}): ${signers.map((s, i) => `${i + 1}. ${s.name}`).join('; ')}`];
  for (const p of pages) {
    lines.push(`--- Page ${p.page} ---`);
    for (const s of p.segments) lines.push(`${s.id}|${s.kind}|x${s.x.toFixed(3)} y${s.y.toFixed(3)} w${s.w.toFixed(3)} h${s.h.toFixed(3)}|${s.kind === 'text' ? s.text.slice(0, 100) : ''}`);
  }
  return lines.join('\n');
}

// Field sizes in PDF points (1/72 inch), matching the manual editor's starting sizes.
const SIZE: Record<EsignFieldType, [number, number]> = { signature: [180, 36], initials: [60, 30], date_signed: [100, 20], full_name: [170, 20], text: [150, 20], checkbox: [14, 14] };
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const r5 = (n: number) => Math.round(n * 1e5) / 1e5;

/** Turns the model's choices into boxes. Everything is clamped to the page; unusable choices are dropped. */
export function planFields(pages: PageSegments[], dims: EsignPage[], picks: Pick[], recipientIds: string[], newId: () => string = () => crypto.randomUUID()): PlannedField[] {
  const where = new Map<number, { page: number; seg: Segment; row: Segment[] }>();
  for (const p of pages) for (const seg of p.segments) where.set(seg.id, { page: p.page, seg, row: p.segments });
  const used = new Set<string>();
  const out: PlannedField[] = [];
  for (const pick of picks) {
    const hit = where.get(pick.segment_id);
    const dim = hit && dims[hit.page - 1];
    if (!hit || !dim || !(pick.type in SIZE)) continue;
    const key = `${pick.segment_id}:${pick.placement}`;
    if (used.has(key)) continue;
    const recipient = recipientIds[clamp(Math.round(pick.signer) || 1, 1, recipientIds.length) - 1];
    if (!recipient) continue;
    const pw = dim.rotation % 180 === 0 ? dim.width : dim.height, ph = dim.rotation % 180 === 0 ? dim.height : dim.width;
    const [dw, dh] = [SIZE[pick.type][0] / pw, SIZE[pick.type][1] / ph];
    const s = hit.seg, bottom = s.y + s.h;
    let x: number, w: number, h = dh, y: number;
    if (pick.type === 'checkbox') {
      w = dw; h = dh;
      x = pick.placement === 'right_of' ? s.x + s.w + 0.006 : pick.placement === 'left_of' ? s.x - w - 0.006 : s.x;
      y = s.y + s.h / 2 - h / 2;
    } else if (pick.placement === 'on') {
      x = s.x; w = Math.max(s.w, 0.04); y = bottom - h;
    } else if (pick.placement === 'above') {
      x = s.x; w = Math.max(s.w, dw); y = s.y - h - 0.004;
    } else if (pick.placement === 'left_of') {
      w = dw; x = s.x - w - 0.008; y = bottom - h;
    } else {
      // Fill the space after the label, stopping before the next thing printed on the same line.
      x = s.x + s.w + 0.008;
      const next = hit.row.filter(o => o.id !== s.id && o.x > s.x + s.w - 0.002 && Math.abs((o.y + o.h) - bottom) < Math.max(s.h, 0.01)).sort((a, b) => a.x - b.x)[0];
      const room = (next ? next.x - 0.008 : 0.94) - x;
      if (room < 0.03) continue;
      w = Math.min(room, Math.max(dw, pick.type === 'text' ? room : dw)); y = bottom - h;
    }
    w = clamp(w, 0.012, 1); h = clamp(h, 0.012, 1);
    x = clamp(x, 0, 1 - w); y = clamp(y, 0, 1 - h);
    used.add(key);
    out.push({ id: newId(), recipient_id: recipient, page: hit.page, type: pick.type, x: r5(x), y: r5(y), w: r5(w), h: r5(h),
      required: pick.type !== 'checkbox', label: String(pick.label ?? '').trim().slice(0, 80) });
  }
  return out.slice(0, 200);
}
