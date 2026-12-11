// Build-time renderer: turns a public route into the HTML its React page produces,
// plus the head tags the page declares. Used only by scripts/prerender-plugin.ts.
import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "@/components/ui/tooltip";
import { I18nProvider } from "@/components/I18nProvider";
import { AuthProvider } from "@/contexts/AuthContext";
import { SeoHeadCollector, type SeoHead } from "@/lib/seo-head";
import { AppRoutes } from "./App";
import { KB_ARTICLES } from "@/lib/kb-data";

export { UTILITY_PAGE_HEADS as shellHeads } from "@/lib/utility-page-heads";

/** Public pages that are not listed in a sitemap but should still get their own first-load HTML. */
export const extraRoutes = ["/free-liability-waiver", "/free-waiver-template", ...KB_ARTICLES.map((a) => `/docs/${a.id}`)];

export function render(path: string): { html: string; head: SeoHead | null } {
  const collector: { head?: SeoHead } = {};
  const html = renderToString(
    <SeoHeadCollector.Provider value={collector}>
      <QueryClientProvider client={new QueryClient()}>
        <TooltipProvider>
          <StaticRouter location={path}>
            <I18nProvider>
              <AuthProvider>
                <AppRoutes />
              </AuthProvider>
            </I18nProvider>
          </StaticRouter>
        </TooltipProvider>
      </QueryClientProvider>
    </SeoHeadCollector.Provider>,
  );
  return { html, head: collector.head ?? null };
}
