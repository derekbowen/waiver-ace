import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { EsignPage, TextSegment } from "./esign";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export type { PDFDocumentProxy };

export class PdfReadError extends Error {
  constructor(message: string, public code: "protected" | "corrupt") { super(message); }
}

/** Opens a PDF for display. Judges the file by its content and explains what is wrong when it can't be read. */
export async function openPdf(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  try {
    return await pdfjs.getDocument({ data: new Uint8Array(data), isEvalSupported: false }).promise;
  } catch (err) {
    const name = (err as { name?: string })?.name;
    if (name === "PasswordException") throw new PdfReadError("That PDF is password-protected. Remove the password and upload it again.", "protected");
    throw new PdfReadError("We couldn't read that file as a PDF. It may be damaged or not a PDF at all.", "corrupt");
  }
}

/** Each page's visible size (PDF points) and rotation, matching what the server records. */
export async function readPages(doc: PDFDocumentProxy): Promise<EsignPage[]> {
  const pages: EsignPage[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const [x0, y0, x1, y1] = page.view;
    pages.push({ width: Math.abs(x1 - x0), height: Math.abs(y1 - y0), rotation: ((page.rotate % 360) + 360) % 360 });
  }
  return pages;
}

const BLANK = /(_{3,}|\.{6,}|…{3,}|\[\s{0,3}\]|[☐□▢])/;
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/**
 * The document's wording and blank lines with their positions, as fractions of each displayed page from its top-left.
 * Used to place fields automatically; a scanned PDF has no text and returns nothing.
 */
export async function readSegments(doc: PDFDocumentProxy, maxPages = 60): Promise<{ page: number; segments: TextSegment[] }[]> {
  const measure = document.createElement("canvas").getContext("2d");
  const out: { page: number; segments: TextSegment[] }[] = [];
  let id = 0;
  for (let n = 1; n <= Math.min(doc.numPages, maxPages); n++) {
    const page = await doc.getPage(n);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const raw: Omit<TextSegment, "id">[] = [];
    for (const item of content.items) {
      if (!("str" in item) || !item.str.trim()) continue;
      const t = pdfjs.Util.transform(viewport.transform, item.transform);
      const height = Math.hypot(t[2], t[3]) || item.height || 10;
      const left = t[4], top = t[5] - height, width = item.width;
      if (!(width > 0)) continue;
      // Split a run such as "Signature: ______ Date: ____" into its wording and its blanks, sharing the width by how wide each part prints.
      const parts = item.str.split(BLANK).filter((p) => p !== "");
      if (measure) measure.font = `${Math.max(6, height)}px Helvetica, Arial, sans-serif`;
      const widths = parts.map((p) => (measure ? measure.measureText(p).width : p.length) || 0.001);
      const total = widths.reduce((a, b) => a + b, 0);
      let x = left;
      parts.forEach((part, i) => {
        const w = (widths[i] / total) * width;
        const kind = /^[☐□▢]$|^\[\s{0,3}\]$/.test(part) ? "box" : BLANK.test(part) ? "blank" : "text";
        if (kind !== "text" || part.trim()) {
          raw.push({ kind, text: kind === "text" ? part.trim().slice(0, 160) : "", x: x / viewport.width, y: top / viewport.height, w: w / viewport.width, h: height / viewport.height });
        }
        x += w;
      });
    }
    // Join neighbouring pieces of the same kind on one line, so a sentence or a long blank is one segment.
    raw.sort((a, b) => (Math.abs(a.y - b.y) < 0.004 ? a.x - b.x : a.y - b.y));
    const merged: Omit<TextSegment, "id">[] = [];
    for (const s of raw) {
      const last = merged[merged.length - 1];
      if (last && last.kind === s.kind && s.kind !== "box" && Math.abs(last.y - s.y) < 0.004 && s.x - (last.x + last.w) < last.h * 1.2 && s.x >= last.x) {
        last.w = s.x + s.w - last.x;
        if (s.kind === "text") last.text = `${last.text} ${s.text}`.slice(0, 160);
      } else merged.push({ ...s });
    }
    out.push({ page: n, segments: merged.slice(0, 1500).map((s) => ({ ...s, id: id++, x: clamp01(s.x), y: clamp01(s.y), w: clamp01(Math.min(s.w, 1 - clamp01(s.x))), h: clamp01(Math.min(s.h, 1 - clamp01(s.y))) })) });
  }
  return out;
}
