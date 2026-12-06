import { PDFDocument, degrees, rgb, type PDFFont } from 'npm:pdf-lib@1.17.1';
import * as fontkit from 'npm:fontkit@2.0.4';
import { fontData } from '../pdf-fonts.ts';
import cjkAsset from '../cjk-font.asset.json' with { type: 'json' };

export interface SignedField { id: string; recipient_id: string; page: number; type: string; x: number; y: number; w: number; h: number; value: unknown }
export interface SignedRecipient { id: string; name: string; email: string; signed_at: string | null; consent_text: string | null; ip_address: string | null; user_agent: string | null }
export interface SignedEvidence { id: string; title: string; source_sha256: string; sent_at: string; completed_at: string | null; esign_fields: SignedField[]; esign_recipients: SignedRecipient[] }
const cache = new Map<number, Uint8Array>();
async function fontBytes(i: number): Promise<Uint8Array> {
  const cached = cache.get(i); if (cached) return cached;
  let bytes: Uint8Array;
  if (i === 4) {
    const res = await fetch(`https://www.rentalwaivers.com${cjkAsset.url}`);
    if (!res.ok) throw new Error('International font is temporarily unavailable. Please try again.');
    bytes = new Uint8Array(await res.arrayBuffer());
  } else {
    const zipped = Uint8Array.from(atob(fontData[i]), c => c.charCodeAt(0));
    bytes = new Uint8Array(await new Response(new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  }
  cache.set(i, bytes); return bytes;
}
// Adapt fontkit 2's synchronous subset encoder to pdf-lib's stream interface.
const kit = { create(bytes: Uint8Array) {
  const font = fontkit.create(bytes) as any;
  const original = font.createSubset.bind(font);
  font.createSubset = () => {
    const subset = original();
    subset.encodeStream = () => {
      const handlers: Record<string, (value?: unknown) => void> = {};
      const stream = { on(event: string, handler: (value?: unknown) => void) { handlers[event] = handler; return stream; } };
      queueMicrotask(() => { try { handlers.data?.(subset.encode()); handlers.end?.(); } catch (e) { handlers.error?.(e); } });
      return stream;
    };
    return subset;
  };
  return font;
} };
export async function hashPdf(bytes: Uint8Array): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', Uint8Array.from(bytes))), b => b.toString(16).padStart(2, '0')).join('');
}
export function pageTransform(rotation: number, width: number, height: number) {
  const r = ((rotation % 360) + 360) % 360;
  if (r === 90) return { width: height, height: width, x: 0, y: width, rotation: -90 };
  if (r === 180) return { width, height, x: width, y: height, rotation: -180 };
  if (r === 270) return { width: height, height: width, x: height, y: 0, rotation: -270 };
  if (r !== 0) throw new Error('Unsupported PDF page rotation. Export this PDF again before sending.');
  return { width, height, x: 0, y: 0, rotation: 0 };
}
export async function buildSignedPdf(source: Uint8Array, evidence: SignedEvidence, certificate = true): Promise<Uint8Array> {
  if (await hashPdf(source) !== evidence.source_sha256) throw new Error('The source PDF failed its integrity check.');
  const src = await PDFDocument.load(source, { updateMetadata: false });
  src.getForm().flatten(); // Preserve existing PDF form appearances in the flattened signed copy.
  const pdf = await PDFDocument.create(); pdf.registerFontkit(kit);
  const fonts = new Map<number, PDFFont>();
  async function choose(text: string): Promise<PDFFont> {
    const chars = Array.from(text).map(c => c.codePointAt(0) ?? 32);
    for (let i = 0; i < 5; i++) {
      let font = fonts.get(i);
      if (!font) { font = await pdf.embedFont(await fontBytes(i), { subset: true }); fonts.set(i, font); }
      const supported = new Set(font.getCharacterSet());
      if (chars.every(c => supported.has(c))) return font;
    }
    throw new Error('This text contains unsupported characters. Please contact the sender.');
  }
  async function drawText(page: ReturnType<PDFDocument['addPage']>, text: string, x: number, y: number, w: number, h: number, max = 12) {
    const clean = text.normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ');
    if (!clean) return;
    const font = await choose(clean);
    const size = Math.min(max, h * 0.6, (w - 2) / Math.max(1, font.widthOfTextAtSize(clean, 1)));
    if (size < 3) throw new Error('Text is too long for its field. Shorten it or ask the sender for a larger field.');
    page.drawText(clean, { x: x + 1, y: y + (h - size) / 2, font, size, color: rgb(0.08, 0.08, 0.08) });
  }
  for (const [i, sourcePage] of src.getPages().entries()) {
    const crop = sourcePage.getCropBox();
    const t = pageTransform(sourcePage.getRotation().angle, crop.width, crop.height);
    const page = pdf.addPage([t.width, t.height]);
    if (sourcePage.node.Contents()) {
      const embedded = await pdf.embedPage(sourcePage, { left: crop.x, bottom: crop.y, right: crop.x + crop.width, top: crop.y + crop.height });
      page.drawPage(embedded, { x: t.x, y: t.y, width: crop.width, height: crop.height, rotate: degrees(t.rotation) });
    }
    for (const f of evidence.esign_fields.filter(f => f.page === i + 1)) {
      if (f.value == null) continue;
      const x = f.x * t.width, y = (1 - f.y - f.h) * t.height, w = f.w * t.width, h = f.h * t.height;
      if (f.type === 'signature' || f.type === 'initials') {
        const v = f.value as { kind?: string; text?: string; data?: string };
        if (v.kind === 'drawn') {
          const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(v.data ?? '');
          if (!match || match[1].length > 700000) throw new Error('Please draw your signature again.');
          let image;
          try { image = await pdf.embedPng(Uint8Array.from(atob(match[1]), c => c.charCodeAt(0))); }
          catch { throw new Error('Please draw your signature again.'); }
          const scale = Math.min(w / image.width, h / image.height);
          page.drawImage(image, { x, y, width: image.width * scale, height: image.height * scale });
        } else await drawText(page, v.text ?? '', x, y, w, h, 18);
      } else if (f.type === 'checkbox') {
        if (f.value === true) {
          page.drawLine({ start: { x: x + w * .15, y: y + h * .5 }, end: { x: x + w * .4, y: y + h * .2 }, thickness: 1.5 });
          page.drawLine({ start: { x: x + w * .4, y: y + h * .2 }, end: { x: x + w * .85, y: y + h * .85 }, thickness: 1.5 });
        }
      } else await drawText(page, String(f.value), x, y, w, h);
    }
  }
  if (certificate) {
    let page = pdf.addPage([612, 792]); let y = 742;
    const line = async (text: string) => {
      // Wrap without removing evidence, including long identifiers and consent text.
      for (const paragraph of text.split('\n')) {
        let part = '';
        for (const c of paragraph) {
          if (part.length >= 75) {
            if (y < 60) { page = pdf.addPage([612, 792]); y = 742; }
            await drawText(page, part, 40, y - 15, 532, 18, 10); y -= 19; part = '';
          }
          part += c;
        }
        if (y < 60) { page = pdf.addPage([612, 792]); y = 742; }
        await drawText(page, part, 40, y - 15, 532, 18, 10); y -= 19;
      }
    };
    await line(`RentalWaivers — Completion certificate\nWaiver: ${evidence.title}\nRequest: ${evidence.id}\nSent (UTC): ${evidence.sent_at}\nCompleted (UTC): ${evidence.completed_at ?? ''}\nOriginal PDF SHA-256: ${evidence.source_sha256}`);
    for (const r of evidence.esign_recipients) await line(`\nSigner: ${r.name}\nEmail: ${r.email}\nSigned (UTC): ${r.signed_at ?? ''}\nConsent: ${r.consent_text ?? ''}\nIP: ${r.ip_address ?? ''}\nDevice: ${r.user_agent ?? ''}`);
    await pdf.attach(new TextEncoder().encode(JSON.stringify(evidence)), 'signature-evidence.json', { mimeType: 'application/json' });
  }
  pdf.setTitle(evidence.title); pdf.setProducer('RentalWaivers uploaded-PDF signatures v1');
  const date = new Date(evidence.completed_at ?? evidence.sent_at); pdf.setCreationDate(date); pdf.setModificationDate(date);
  return await pdf.save();
}
