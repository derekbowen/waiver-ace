import { createContext, useContext } from "react";

/** Head tags a public page declares for itself. */
export interface SeoHead {
  title: string;
  description: string;
  canonicalPath: string;
  noindex?: boolean;
}

/**
 * Only provided while pages are rendered to static HTML at build time
 * (src/prerender.tsx). In the browser it is null and reporting is a no-op.
 */
export const SeoHeadCollector = createContext<{ head?: SeoHead } | null>(null);

/** Tells the build-time renderer which head tags this page wants. */
export function useReportSeoHead(head: SeoHead | null) {
  const collector = useContext(SeoHeadCollector);
  if (collector && head) collector.head = head;
}
