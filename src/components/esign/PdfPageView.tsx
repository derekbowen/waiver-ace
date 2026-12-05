import { useEffect, useRef, useState, type ReactNode } from "react";
import type { PDFDocumentProxy } from "@/lib/esign-pdf";
import { displaySize, type EsignPage } from "@/lib/esign";

interface Props {
  doc: PDFDocumentProxy;
  pageNumber: number;
  page: EsignPage;
  children?: ReactNode;
  className?: string;
  /** Called with the tapped point as fractions of the page. */
  onPoint?: (at: { x: number; y: number }) => void;
}

/** One PDF page drawn to fit its container. Children are laid over it in percentages, so they stay put at any size. */
export function PdfPageView({ doc, pageNumber, page, children, className, onPoint }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const [near, setNear] = useState(false);
  const size = displaySize(page);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const seen = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) setNear(true); }, { rootMargin: "800px 0px" });
    seen.observe(el);
    // Redraw only when the width really changes, not on every pixel of a resize.
    const resized = new ResizeObserver(([entry]) => setWidth((w) => (Math.abs(entry.contentRect.width - w) > 16 ? Math.round(entry.contentRect.width) : w)));
    resized.observe(el);
    return () => { seen.disconnect(); resized.disconnect(); };
  }, []);

  useEffect(() => {
    if (!near || !width || !canvas.current) return;
    let cancelled = false;
    let task: { cancel: () => void; promise: Promise<unknown> } | null = null;
    void doc.getPage(pageNumber).then((pdfPage) => {
      if (cancelled || !canvas.current) return;
      const scale = (width / size.width) * Math.min(window.devicePixelRatio || 1, 2);
      const viewport = pdfPage.getViewport({ scale });
      const target = canvas.current;
      target.width = Math.floor(viewport.width);
      target.height = Math.floor(viewport.height);
      task = pdfPage.render({ canvasContext: target.getContext("2d")!, viewport });
      task.promise.catch(() => undefined);   // a cancelled draw is expected when the size changes mid-render
    });
    return () => { cancelled = true; task?.cancel(); };
  }, [doc, pageNumber, near, width, size.width]);

  return (
    <div
      ref={box}
      data-testid={`pdf-page-${pageNumber}`}
      className={`relative w-full overflow-hidden rounded-md border bg-white shadow-sm ${className ?? ""}`}
      style={{ aspectRatio: `${size.width} / ${size.height}` }}
      onClick={onPoint ? (e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        onPoint({ x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height });
      } : undefined}
    >
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" aria-label={`Page ${pageNumber} of the document`} role="img" />
      {children}
    </div>
  );
}
