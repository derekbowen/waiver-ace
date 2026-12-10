import { PDFDocument } from "npm:pdf-lib@1.17.1";
import { ESIGN_MAX_PAGES, looksLikePdf, type EsignPage } from "./policy.ts";

export class PdfProblem extends Error {
  constructor(public code: "not_pdf" | "protected" | "corrupt" | "too_many_pages") { super(code); }
}

/** Reads the real content of an upload: page count, each page's visible size and rotation. */
export async function inspectPdf(bytes: Uint8Array): Promise<EsignPage[]> {
  if (!looksLikePdf(bytes)) throw new PdfProblem("not_pdf");
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new PdfProblem(/encrypt/i.test(message) ? "protected" : "corrupt");
  }
  const pages = doc.getPages();
  if (pages.length < 1) throw new PdfProblem("corrupt");
  if (pages.length > ESIGN_MAX_PAGES) throw new PdfProblem("too_many_pages");
  return pages.map((page) => {
    const box = page.getCropBox();
    return { width: round(box.width), height: round(box.height), rotation: ((page.getRotation().angle % 360) + 360) % 360 };
  });
}
const round = (n: number) => Math.round(n * 100) / 100;
