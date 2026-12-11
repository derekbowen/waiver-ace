// First-load HTML and structured data for /integrations and /integrations/{slug}.
// The React pages and the Vite plugin both read the same catalog through this file,
// so visitors and crawlers see the same content.
import {
  HUB, INTEGRATIONS, INTEGRATION_PRICING_LINE, STATUS_LABEL, getIntegration, integrationDescription, integrationH1, integrationTitle,
  type IntegrationEntry,
} from "./integration-catalog";

const SITE = "https://www.rentalwaivers.com";
const names = (s: IntegrationEntry["status"]) => INTEGRATIONS.filter((i) => i.status === s && i.matrix).map((i) => i.name).join(", ");

export const hubFaq = [
  { question: "Which booking systems connect directly?", answer: `${names("direct")}. Each sends bookings straight to RentalWaivers.` },
  { question: "Which need Zapier, Make or custom code?", answer: `${names("middleware")} and Sharetribe. RentalWaivers has not built a direct connection for these and does not publish its own Zapier or Make app; you use their generic webhook step.` },
  { question: "Which are not available?", answer: `${names("unavailable")}. Their APIs are restricted to approved partners, or they have no way to push bookings out.` },
  { question: "Have these connections been tested with real accounts?", answer: "Smoobu is confirmed: a live Smoobu account sent a real reservation and it produced a waiver request. Hostaway, Guesty and Uplisting are tested against each provider's published format but have not yet been confirmed with a live provider account, so check that your first real booking produces a waiver." },
  { question: "Does RentalWaivers change my bookings?", answer: "No. It does not change booking status, add tags or notes, or affect door codes." },
  { question: "What does it cost?", answer: INTEGRATION_PRICING_LINE },
];

const faqLd = (items: { question: string; answer: string }[]) => ({
  "@context": "https://schema.org", "@type": "FAQPage",
  mainEntity: items.map((f) => ({ "@type": "Question", name: f.question, acceptedAnswer: { "@type": "Answer", text: f.answer } })),
});
const crumbLd = (trail: { name: string; url: string }[]) => ({
  "@context": "https://schema.org", "@type": "BreadcrumbList",
  itemListElement: trail.map((t, n) => ({ "@type": "ListItem", position: n + 1, name: t.name, item: t.url })),
});
const HOME = { name: "Home", url: `${SITE}/` };
const HUB_CRUMB = { name: "Integrations", url: `${SITE}${HUB.path}` };

export function hubSchemas(): object[] {
  return [crumbLd([HOME, HUB_CRUMB]), faqLd(hubFaq)];
}
export function integrationSchemas(p: IntegrationEntry): object[] {
  const url = `${SITE}/integrations/${p.slug}`;
  return [
    crumbLd([HOME, HUB_CRUMB, { name: p.name, url }]),
    faqLd(p.faqs),
    // HowTo only where the visible steps really are a setup procedure.
    ...(p.status === "unavailable" ? [] : [{
      "@context": "https://schema.org", "@type": "HowTo", name: `How to set up ${p.name} waivers`, description: p.summary,
      step: p.setupSteps.map((text, n) => ({ "@type": "HowToStep", position: n + 1, name: `Step ${n + 1}`, text })),
    }]),
  ];
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const ul = (items: string[]) => `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`;
const ol = (items: string[]) => `<ol>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ol>`;
const faqHtml = (items: { question: string; answer: string }[]) => `<h2>Frequently Asked Questions</h2>${items.map((f) => `<h3>${esc(f.question)}</h3><p>${esc(f.answer)}</p>`).join("")}`;

function page(shell: string, o: { title: string; description: string; path: string; body: string; schemas: object[] }): string {
  const url = `${SITE}${o.path}`;
  const ld = o.schemas.map((s) => `<script type="application/ld+json">${JSON.stringify(s).replace(/</g, "\\u003c")}</script>`).join("");
  return shell
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(o.title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*/, `$1${esc(o.description)}`)
    .replace(/(<link rel="canonical" href=")[^"]*/, `$1${url}`)
    .replace(/(<meta property="og:url" content=")[^"]*/, `$1${url}`)
    .replace(/(<meta property="og:title" content=")[^"]*/, `$1${esc(o.title)}`)
    .replace(/(<meta name="twitter:title" content=")[^"]*/, `$1${esc(o.title)}`)
    .replace(/(<meta property="og:description" content=")[^"]*/, `$1${esc(o.description)}`)
    .replace(/(<meta name="twitter:description" content=")[^"]*/, `$1${esc(o.description)}`)
    .replace("</head>", `${ld}</head>`)
    .replace('<div id="root"></div>', `<div id="root"><main>${o.body}</main></div>`);
}

/** Paths that get their own first-load HTML. */
export const INTEGRATION_HTML_PATHS = [HUB.path, ...INTEGRATIONS.map((i) => `/integrations/${i.slug}`)];

export function integrationHtml(shell: string, path: string): string | null {
  if (path === HUB.path) {
    const body = `<h1>${esc(HUB.h1)}</h1><p>${esc(HUB.intro)}</p>` +
      (["direct", "middleware", "unavailable"] as const).map((s) => `<h2>${esc(STATUS_LABEL[s])}</h2><ul>${INTEGRATIONS.filter((i) => i.status === s)
        .map((i) => `<li><a href="/integrations/${i.slug}">${esc(i.name)}</a>: ${esc(i.summary.split(". ")[0])}.</li>`).join("")}</ul>`).join("") +
      faqHtml(hubFaq) + `<p><a href="/signup">Create a free account</a></p>`;
    return page(shell, { title: HUB.title, description: HUB.description, path, body, schemas: hubSchemas() });
  }
  const p = getIntegration(path.replace("/integrations/", ""));
  if (!p) return null;
  const body =
    `<nav><a href="/">Home</a> / <a href="/integrations">Integrations</a> / ${esc(p.name)}</nav>` +
    `<p>${esc(STATUS_LABEL[p.status])}</p><h1>${esc(integrationH1(p))}</h1><p>For ${esc(p.audience)}</p><p>${esc(p.summary)}</p>` +
    `<h2>How It Connects</h2><p>Method: ${esc(p.method)}</p><p>${esc(p.authentication)}</p>${p.blocker ? `<p>${esc(p.blocker)}</p>` : ""}` +
    `<h2>What You Need</h2>${ul(p.requirements)}` +
    `<h2>${p.status === "unavailable" ? "What Works Today" : "Setup Steps"}</h2>${ol(p.setupSteps)}` +
    `<h2>Details Filled In on the Waiver</h2>${ul(p.fields)}` +
    `<h2>What Sends a Waiver Request, and What Does Not</h2>${ul(p.triggers)}${p.ignored.length ? `<h3>Ignored</h3>${ul(p.ignored)}` : ""}` +
    `<h2>Limits to Know Before You Rely on It</h2>${ul(p.limitations)}` +
    `<h2>Troubleshooting</h2>${p.troubleshooting.map((t) => `<h3>${esc(t.problem)}</h3><p>${esc(t.fix)}</p>`).join("")}` +
    faqHtml(p.faqs) + `<p><a href="/integrations">All integrations</a> · <a href="/signup">Create a free account</a></p>`;
  return page(shell, { title: integrationTitle(p), description: integrationDescription(p), path, body, schemas: integrationSchemas(p) });
}
