import { PDFDocument, StandardFonts, rgb } from 'npm:pdf-lib@1.17.1';

// The ready-made signing page every enabled account sees in Templates. It is built in code, not stored per
// organization, so it needs no storage seeding and cannot be deleted or overwritten by an account.
export const STARTER_TEMPLATE_ID = '00000000-0000-4000-8000-000000000001';
export const STARTER_TEMPLATE_NAME = 'Agreement signature page (1 signer)';
const W = 612, H = 792, LEFT = 72;
// Boxes are in points from the top-left of the page; the drawing and the signing fields share them.
const BOXES = [
  { type: 'checkbox', label: 'I agree', x: LEFT, y: 258, w: 14, h: 14 },
  { type: 'full_name', label: 'Full name', x: LEFT, y: 350, w: 300, h: 26 },
  { type: 'signature', label: 'Signature', x: LEFT, y: 428, w: 300, h: 48 },
  { type: 'date_signed', label: 'Date signed', x: 400, y: 450, w: 140, h: 26 },
] as const;
const frac = (n: number) => Math.round(n * 10000) / 10000;

export const starterFields = () => BOXES.map(b => ({
  signer: 1, page: 1, type: b.type as string, x: frac(b.x / W), y: frac(b.y / H), w: frac(b.w / W), h: frac(b.h / H), required: true, label: b.label as string | null,
}));
export const starterSummary = () => ({
  id: STARTER_TEMPLATE_ID, name: STARTER_TEMPLATE_NAME, created_at: '2026-12-12T00:00:00.000Z', page_count: 1, signers: 1, field_count: BOXES.length, builtin: true,
});

export async function starterPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle('Agreement Signature Page');
  const page = doc.addPage([W, H]);
  const font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const text = (s: string, x: number, top: number, size = 11, f = font) => page.drawText(s, { x, y: H - top, size, font: f, maxWidth: 468, lineHeight: 16 });
  const rule = (x: number, top: number, w: number) => page.drawLine({ start: { x, y: H - top }, end: { x: x + w, y: H - top }, thickness: 0.7 });
  text('Agreement Signature Page', LEFT, 90, 20, bold);
  text('By signing below, I confirm that I have read and understood the agreement provided to me with this signature request, that I have had the chance to ask questions about it, and that I agree to its terms.', LEFT, 150);
  text('I agree that my electronic signature on this page has the same effect as a signature written by hand.', LEFT, 208);
  page.drawRectangle({ x: LEFT, y: H - 272, width: 14, height: 14, borderWidth: 0.7, borderColor: rgb(0, 0, 0) });
  text('I have read the agreement and agree to its terms.', LEFT + 24, 269);
  text('Full name', LEFT, 340); rule(LEFT, 378, 300);
  text('Signature', LEFT, 418); rule(LEFT, 478, 300);
  text('Date', 400, 418); rule(400, 478, 140);
  text('General signature page. Not legal advice; have your own agreement reviewed by an attorney.', LEFT, 752, 8);
  return await doc.save();
}
