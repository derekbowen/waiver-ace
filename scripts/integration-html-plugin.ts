import { promises as fs } from "fs";
import path from "path";
import type { Plugin } from "vite";
import { INTEGRATION_HTML_PATHS, integrationHtml } from "../src/lib/integration-html";

// Gives /integrations and each /integrations/{platform} page its own first-load HTML:
// title, description, canonical, structured data and the page text, all from the shared catalog.
export function integrationHtmlPlugin(): Plugin {
  let outDir = "dist";
  return {
    name: "integration-first-load-html",
    configResolved(c) { outDir = path.resolve(c.root, c.build.outDir); },
    transformIndexHtml(html, ctx) {
      const url = (ctx.originalUrl || ctx.path || "").split("?")[0].replace(/\/$/, "");
      return (ctx.server && INTEGRATION_HTML_PATHS.includes(url) && integrationHtml(html, url)) || html;
    },
    async writeBundle() {
      const shell = await fs.readFile(path.join(outDir, "index.html"), "utf8");
      for (const route of INTEGRATION_HTML_PATHS) {
        const out = integrationHtml(shell, route);
        if (!out) continue;
        const base = path.join(outDir, route.slice(1));
        await fs.mkdir(base, { recursive: true });
        await fs.writeFile(path.join(base, "index.html"), out);
        await fs.writeFile(`${base}.html`, out);
      }
    },
  };
}
