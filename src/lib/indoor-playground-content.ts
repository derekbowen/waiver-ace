// Single source for the indoor playground page: rendered by React and baked into first-load HTML.
import { breadcrumbSchema, faqSchema } from "./structured-data";
export const PLAYGROUND_PATH = "/industries/indoor-playground-waiver-software";
export const playground = {
  metaTitle: "Indoor Playground & Soft Play Waiver Software | RentalWaivers",
  metaDescription: "Parents scan one QR code, add every child to a single waiver and sign on their phone. One credit per completed parent waiver. Start with 100 free credits.",
  canonical: `https://www.rentalwaivers.com${PLAYGROUND_PATH}`,
  eyebrow: "Indoor Playgrounds · Soft Play · Kids Zones",
  h1: "Digital Waivers for Indoor Playgrounds and Soft Play Centers",
  answer: "If one parent signs a single waiver listing three children, the business uses one credit.",
  intro: "A parent walks in with three kids. What do they scan, how do they add the children, what does your employee see when they finish, and how many credits does that visit use? Here is the exact front-desk flow.",
  stepsTitle: "Parent check-in, step by step",
  steps: [
    { title: "1. The parent scans one QR code at your front desk", body: "Maria walks in with Leo (7), Ava (5) and Sam (3). She scans the QR sign at your counter with her own phone. No app download and no account needed." },
    { title: "2. She adds all three children to one waiver", body: "Maria enters her own name as the parent or guardian, then adds each child with a separate first and last name — Leo, Ava and Sam — and signs once with her finger." },
    { title: "3. Your employee sees a check-in pass", body: "When Maria finishes, her phone shows a check-in pass with a code like WVR-4821-KT. Your employee scans it at the Check-In screen, or types the code, and sees the signed waiver with all three children listed." },
    { title: "4. The visit uses one credit", body: "Billing is per completed parent waiver, not per child. Maria's waiver covers three kids and uses 1 credit. Optional extras such as photo capture add credits only if you turn them on." },
  ],
  faq: [
    { question: "How much does one family visit cost in credits?", answer: "One credit per completed parent waiver, even when it lists several children." },
    { question: "Can a parent sign for all their children on one waiver?", answer: "Yes. One parent or guardian adds every child to a single waiver, each with their own first and last name, and signs once." },
    { question: "How do birthday parties and groups sign?", answer: "Share the same signing link in your booking or birthday-party confirmation so each parent signs for their own children before they arrive. Anyone who has not signed yet scans the QR code at your front desk. Each completed parent waiver uses one credit." },
    { question: "Can I switch from paper waivers?", answer: "Yes. Put the QR sign at your front desk and parents sign on their own phones, with no app download and no account needed. Every new account gets 100 free credits, and a printed QR sign is a one-time 5 credits." },
    { question: "What does my front-desk employee use?", answer: "The Check-In screen in your account. Scan the parent's pass with the device camera or type the code to confirm the waiver is signed." },
    { question: "Can parents sign before they arrive?", answer: "Yes. Share the same signing link in your booking or birthday-party confirmation so families arrive already checked in." },
  ],
  breadcrumbs: [
    { name: "Home", url: "https://www.rentalwaivers.com/" },
    { name: "Industries", url: "https://www.rentalwaivers.com/industries" },
    { name: "Indoor Playgrounds", url: `https://www.rentalwaivers.com${PLAYGROUND_PATH}` },
  ],
  fictionNote: "Maria, Leo, Ava and Sam are a fictional example family.",
  cta: "Start with 100 free credits",
};

const ld = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Rewrites the app shell's head tags and pre-fills #root with the same page text. */
export function playgroundHtml(shell: string): string {
  const p = playground;
  let html = shell
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(p.metaTitle)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*/, `$1${esc(p.metaDescription)}`)
    .replace(/(<link rel="canonical" href=")[^"]*/, `$1${p.canonical}`)
    .replace(/(<meta property="og:url" content=")[^"]*/, `$1${p.canonical}`)
    .replace(/(<meta property="og:title" content=")[^"]*/, `$1${esc(p.metaTitle)}`)
    .replace(/(<meta name="twitter:title" content=")[^"]*/, `$1${esc(p.metaTitle)}`)
    .replace(/(<meta property="og:description" content=")[^"]*/, `$1${esc(p.metaDescription)}`)
    .replace(/(<meta name="twitter:description" content=")[^"]*/, `$1${esc(p.metaDescription)}`);
  const body = `<main><p>${esc(p.eyebrow)}</p><h1>${esc(p.h1)}</h1><p><strong>${esc(p.answer)}</strong></p><p>${esc(p.intro)}</p><h2>${esc(p.stepsTitle)}</h2>${p.steps.map((s) => `<h3>${esc(s.title)}</h3><p>${esc(s.body)}</p>`).join("")}<p>${esc(p.fictionNote)}</p><h2>Frequently Asked Questions</h2>${p.faq.map((f) => `<h3>${esc(f.question)}</h3><p>${esc(f.answer)}</p>`).join("")}<p><a href="/industries">All industries</a></p><p><a href="/signup">${esc(p.cta)}</a></p></main>`;
  html = html.replace("</head>", `${ld(breadcrumbSchema(p.breadcrumbs))}${ld(faqSchema(p.faq))}</head>`);
  return html.replace('<div id="root"></div>', `<div id="root">${body}</div>`);
}
