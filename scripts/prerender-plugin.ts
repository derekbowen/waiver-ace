import { promises as fs } from "fs";
import path from "path";
import { pathToFileURL } from "url";
import { build, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";

import { SITE, applyHead, applyHomeFirstPaint, applyHomeNoscript, applyPage } from "./prerender-html";

/** Every path listed in the public sitemaps. */
async function sitemapPaths(root: string): Promise<string[]> {
  const dir = path.join(root, "public");
  const files = (await fs.readdir(dir)).filter((f) => /^sitemap-.*\.xml$/.test(f));
  const paths = new Set<string>();
  for (const f of files) {
    const xml = await fs.readFile(path.join(dir, f), "utf8");
    for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
      if (!m[1].startsWith(SITE) || m[1].endsWith(".xml")) continue;
      const p = m[1].slice(SITE.length).replace(/\/$/, "");
      if (p) paths.add(p); // "/" stays the plain shell: it is also the fallback for signed-in and signing routes
    }
  }
  return [...paths].sort();
}

/**
 * After the normal build, renders every sitemap page with the real React pages and writes
 * its first-load HTML (own title, description, canonical, heading, text and links).
 * Pages that already got a file from another plugin are left alone. A failure here never
 * fails the build: affected pages simply keep the plain app shell.
 */
export function prerenderPlugin(): Plugin {
  let root = process.cwd();
  let outDir = "dist";
  let mode = "production";
  return {
    name: "public-pages-first-load-html",
    apply: "build",
    configResolved(c) { root = c.root; outDir = path.resolve(c.root, c.build.outDir); mode = c.mode; },
    async closeBundle() {
      const tmp = path.join(root, "node_modules", ".prerender");
      try {
        await build({
          root, mode, configFile: false, logLevel: "warn", publicDir: false,
          plugins: [react()],
          resolve: { alias: { "@": path.resolve(root, "src") } },
          build: {
            ssr: path.resolve(root, "src/prerender.tsx"), outDir: tmp, emptyOutDir: true, minify: false,
            rollupOptions: { output: { format: "es", entryFileNames: "prerender.mjs", chunkFileNames: "[name]-[hash].mjs" } },
          },
        });
        const { render, extraRoutes, shellHeads } = await import(`${pathToFileURL(path.join(tmp, "prerender.mjs")).href}?t=${Date.now()}`);
        const shell = await fs.readFile(path.join(outDir, "index.html"), "utf8");
        const skipped: string[] = [];
        let written = 0, kept = 0;
        for (const route of [...new Set([...(await sitemapPaths(root)), ...(extraRoutes as string[])])]) {
          const base = path.join(outDir, route.slice(1));
          const exists = await fs.stat(path.join(base, "index.html")).then(() => true, () => false);
          if (exists) { kept++; continue; }
          let out: string | null = null;
          try {
            const { html, head } = render(route);
            if (head && /<h1[\s>]/.test(html)) out = applyPage(shell, head, html);
          } catch (err) {
            console.warn(`[prerender] ${route} failed:`, (err as Error).message);
          }
          if (!out) { skipped.push(route); continue; }
          await fs.mkdir(base, { recursive: true });
          await fs.writeFile(path.join(base, "index.html"), out);
          await fs.writeFile(`${base}.html`, out);
          written++;
        }
        // Sign-in and other utility screens: own head tags only, the app draws the screen itself.
        let heads = 0;
        for (const head of (shellHeads ?? []) as Parameters<typeof applyHead>[1][]) {
          const base = path.join(outDir, head.canonicalPath.slice(1));
          if (await fs.stat(path.join(base, "index.html")).then(() => true, () => false)) continue;
          const out = applyHead(shell, head);
          await fs.mkdir(base, { recursive: true });
          await fs.writeFile(path.join(base, "index.html"), out);
          await fs.writeFile(`${base}.html`, out);
          heads++;
        }
        try {
          const home = render("/").html;
          if (/<h1[\s>]/.test(home)) await fs.writeFile(path.join(outDir, "index.html"), applyHomeNoscript(applyHomeFirstPaint(shell, home), home));
        } catch (err) {
          console.warn("[prerender] homepage text skipped:", (err as Error).message);
        }
        console.log(`[prerender] wrote ${written} pages, ${heads} utility heads, kept ${kept} from other plugins, skipped ${skipped.length}${skipped.length ? `: ${skipped.slice(0, 20).join(", ")}` : ""}`);
      } catch (err) {
        console.error("[prerender] skipped, pages keep the plain app shell:", err);
      } finally {
        await fs.rm(tmp, { recursive: true, force: true });
      }
    },
  };
}
