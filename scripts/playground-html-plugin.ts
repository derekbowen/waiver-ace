import { promises as fs } from "fs";
import path from "path";
import type { Plugin } from "vite";
import { PLAYGROUND_PATH, playgroundHtml } from "../src/lib/indoor-playground-content";

// Serves the playground route's first-load HTML with its own head tags and page text.
export function playgroundHtmlPlugin(): Plugin {
  let outDir = "dist";
  return {
    name: "playground-first-load-html",
    configResolved(c) { outDir = path.resolve(c.root, c.build.outDir); },
    transformIndexHtml(html, ctx) {
      const url = (ctx.originalUrl || ctx.path || "").split("?")[0].replace(/\/$/, "");
      return ctx.server && url === PLAYGROUND_PATH ? playgroundHtml(html) : html;
    },
    async writeBundle() {
      const shell = await fs.readFile(path.join(outDir, "index.html"), "utf8");
      const out = playgroundHtml(shell);
      const base = path.join(outDir, PLAYGROUND_PATH.slice(1));
      await fs.mkdir(base, { recursive: true });
      await fs.writeFile(path.join(base, "index.html"), out);
      await fs.writeFile(`${base}.html`, out);
    },
  };
}
