import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { EsignPage } from "./esign";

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
