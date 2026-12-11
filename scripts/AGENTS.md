# scripts

- prerender-plugin.ts writes first-load HTML at build for every sitemap page plus `extraRoutes` in src/prerender.tsx, rendering the real React pages, so crawlers and visitors get the same content. Why: non-JavaScript crawlers otherwise saw the homepage head and an empty body on every URL.
- A public page declares its head through SeoPageLayout or usePageMeta; both report to src/lib/seo-head.ts. A page that reports no head or has no h1 is skipped and keeps the plain shell.
- The homepage file is also the host's fallback for signed-in and signing routes, so its text goes in <noscript>, never inside #root.
- Paths another plugin already wrote (integrations, indoor playground) are left alone.
- Public screens that are not content pages (sign-up, sign-in, lookups, embeds) get a head-only first-load file from src/lib/utility-page-heads.ts; add a new such route there. Why: the host otherwise serves them the homepage file, with the homepage's title and canonical.
