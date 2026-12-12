# scripts

- prerender-plugin.ts writes first-load HTML at build for every sitemap page plus `extraRoutes` in src/prerender.tsx, rendering the real React pages, so crawlers and visitors get the same content. Why: non-JavaScript crawlers otherwise saw the homepage head and an empty body on every URL.
- A public page declares its head through SeoPageLayout or usePageMeta; both report to src/lib/seo-head.ts. A page that reports no head or has no h1 is skipped and keeps the plain shell.
- The homepage file is also the host's fallback for signed-in and signing routes, so its text goes in <noscript> and its styled copy in an inert <template> that a small script shows only at "/" for signed-out web visitors; never write it inside #root. Why: the homepage otherwise shows nothing until all the app's code has loaded.
- Paths another plugin already wrote (integrations, indoor playground) are left alone.
- Public screens that are not content pages (sign-up, sign-in, lookups, embeds) get a head-only first-load file from src/lib/utility-page-heads.ts; add a new such route there. Why: the host otherwise serves them the homepage file, with the homepage's title and canonical.

- test-counter-access.sh loads a structure-only live public schema in an isolated PostgreSQL instance and proves helper restrictions, actual signing compatibility, rollback and reapply, without writing to live accounts.
