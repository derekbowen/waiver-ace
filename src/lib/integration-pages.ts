// Platform data for the older platform × industry and platform × state pages.
// Everything is derived from the shared capability catalog, so these pages
// cannot describe a connection differently from the product.
import { INTEGRATIONS, INTEGRATION_PRICING_LINE, type IntegrationEntry, type IntegrationStatus } from "./integration-catalog";

export interface IntegrationPlatform {
  slug: string;
  name: string;
  category: string;
  audience: string;
  status: IntegrationStatus;
  connectionMethod: string;
  trigger: string;
  strengths: string[];
  gaps: string[];
  fieldsMapped: string[];
  workflow: { step: number; title: string; description: string }[];
  faqExtra: { question: string; answer: string }[];
  limitations: string[];
}

const GAPS = [
  "A rental agreement sets the terms of the stay; a liability waiver is a separate document about injury risk",
  "A reservation record has no place to name each minor in the party or record a guardian's consent",
  "Booking data shows who booked, not who read and signed a waiver, or when",
];

function toPlatform(i: IntegrationEntry): IntegrationPlatform {
  const strengths =
    i.status === "direct"
      ? [`Connects through ${i.methodPhrase}`, "The waiver request is emailed with the guest's name and arrival date filled in", "Guests sign on their phone; the signed PDF is stored with a timestamp, IP address and device record", "A repeated or updated booking does not send a second request"]
      : i.status === "middleware"
      ? [`Works through ${i.methodPhrase}`, "The waiver request is emailed with the details your workflow passes on", "Guests sign on their phone; the signed PDF is stored with a timestamp, IP address and device record", "A repeated booking number does not send a second request"]
      : ["A reusable signing link you can add to your existing guest messages", "A printable QR code for check-in", "Guests sign on their phone; the signed PDF is stored with a timestamp, IP address and device record", "Your dashboard shows who has signed"];
  return {
    slug: i.slug, name: i.name, category: i.category, audience: i.audience, status: i.status,
    connectionMethod: i.methodPhrase, trigger: i.triggerPhrase, strengths, gaps: GAPS,
    fieldsMapped: i.fields,
    workflow: i.setupSteps.map((description, n) => ({ step: n + 1, title: `Step ${n + 1}`, description })),
    faqExtra: [{ question: "What does it cost?", answer: INTEGRATION_PRICING_LINE }],
    limitations: i.limitations,
  };
}

export const integrationPlatforms: IntegrationPlatform[] = INTEGRATIONS.filter((i) => i.matrix).map(toPlatform);
export function getIntegrationPlatform(slug: string): IntegrationPlatform | undefined {
  return integrationPlatforms.find((p) => p.slug === slug);
}
