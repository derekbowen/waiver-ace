// Cross-joins for the integration page network:
//   platform × industry  -> /integrations/:platformSlug/:industrySlug
//   platform × state     -> /integrations/:platformSlug/state/:stateSlug

import { integrationPlatforms, getIntegrationPlatform, type IntegrationPlatform } from "./integration-pages";
import { allIndustryPages, getIndustryPage, type IndustryPage } from "./industry-pages";
import { stateWaiverLawPages, getStateLawPage, type StateWaiverLawPage } from "./state-waiver-laws";

export interface IntegrationIndustryPair {
  platform: IntegrationPlatform;
  industry: IndustryPage;
}
export interface IntegrationStatePair {
  platform: IntegrationPlatform;
  state: StateWaiverLawPage;
}

export function getIntegrationIndustryPair(platformSlug: string, industrySlug: string): IntegrationIndustryPair | undefined {
  const platform = getIntegrationPlatform(platformSlug);
  const industry = getIndustryPage(industrySlug);
  if (!platform || !industry) return undefined;
  return { platform, industry };
}

export function getIntegrationStatePair(platformSlug: string, stateSlug: string): IntegrationStatePair | undefined {
  const platform = getIntegrationPlatform(platformSlug);
  const state = getStateLawPage(stateSlug);
  if (!platform || !state) return undefined;
  return { platform, state };
}

export function listIntegrationIndustrySlugs() {
  const out: { platformSlug: string; industrySlug: string }[] = [];
  for (const p of integrationPlatforms) for (const i of allIndustryPages) out.push({ platformSlug: p.slug, industrySlug: i.slug });
  return out;
}

export function listIntegrationStateSlugs() {
  const out: { platformSlug: string; stateSlug: string }[] = [];
  for (const p of integrationPlatforms) for (const s of stateWaiverLawPages) out.push({ platformSlug: p.slug, stateSlug: s.slug });
  return out;
}

/* ---------- copy generators: every sentence follows the catalog status ---------- */
import { INTEGRATION_PRICING_LINE, INTEGRATION_PRICING_SHORT } from "./integration-catalog";

/** One honest sentence about how this platform's bookings reach RentalWaivers. */
export function platformHow(p: IntegrationPlatform): string {
  if (p.status === "direct") return `RentalWaivers connects through ${p.connectionMethod}. When ${p.trigger}, the guest is emailed a signing link with their name and arrival date filled in.`;
  if (p.status === "middleware") return `There is no direct ${p.name} connection. Bookings reach RentalWaivers through ${p.connectionMethod}; when ${p.trigger}, the guest is emailed a signing link.`;
  return `RentalWaivers has no ${p.name} connection today, so nothing is sent automatically from a booking. ${p.name} operators add a signing link to their guest messages or use a QR code at check-in.`;
}
export const platformCtaSubtext = INTEGRATION_PRICING_SHORT;
const verb = (p: IntegrationPlatform) => (p.status === "unavailable" ? "Waivers for" : p.status === "direct" ? "Waiver Integration for" : "Waivers via Zapier for");

export function platformIndustryTitle(p: IntegrationPlatform, i: IndustryPage) {
  return `${p.name} ${verb(p)} ${i.name} | RentalWaivers`;
}
export function platformIndustryH1(p: IntegrationPlatform, i: IndustryPage) {
  return `${p.name} ${verb(p)} ${i.name}`;
}
export function platformIndustrySubtitle(p: IntegrationPlatform) {
  return p.status === "direct" ? `Email a waiver request when a ${p.name} booking is confirmed`
    : p.status === "middleware" ? `Pass ${p.name} bookings to RentalWaivers with Zapier, Make or your own code`
    : `Collect signed waivers from ${p.name} guests with a link or QR code`;
}
export function platformIndustryDescription(p: IntegrationPlatform, i: IndustryPage) {
  const lead = p.status === "direct" ? `How ${i.name.toLowerCase()} using ${p.name} email a waiver request for each confirmed booking`
    : p.status === "middleware" ? `How ${i.name.toLowerCase()} using ${p.name} pass bookings to RentalWaivers through Zapier or their own code`
    : `RentalWaivers has no ${p.name} connection yet. How ${i.name.toLowerCase()} on ${p.name} collect waivers with a signing link or QR code`;
  return `${lead}. Setup, fields and limits.`;
}
export function platformIndustryIntro(p: IntegrationPlatform, i: IndustryPage) {
  return `${i.name} operators using ${p.name} already hold the booking details. What a booking system does not hold is a signed waiver. ${platformHow(p)} Guests sign on their phone and the signed PDF is stored with the timestamp, IP address and device of whoever signed.`;
}
export function platformIndustryFaq(p: IntegrationPlatform, i: IndustryPage) {
  return [
    { question: `How do ${p.name} bookings for ${i.name.toLowerCase()} get a waiver?`, answer: platformHow(p) },
    { question: `What are the limits?`, answer: p.limitations.slice(0, 2).join(" ") },
    { question: `What does a ${i.name.toLowerCase()} waiver need to cover?`, answer: i.legalNotes.slice(0, 2).join(". ") + ". You write this into your own waiver template; have an attorney review it." },
    { question: `Can minors in the party be covered?`, answer: `Yes, when the waiver template allows minors. The signing adult names each minor and confirms they are the parent or guardian.` },
    { question: `What does it cost?`, answer: INTEGRATION_PRICING_LINE },
  ];
}

export function platformStateTitle(p: IntegrationPlatform, s: StateWaiverLawPage) {
  return `${p.name} Bookings and Liability Waivers in ${s.state} | RentalWaivers`;
}
export function platformStateH1(p: IntegrationPlatform, s: StateWaiverLawPage) {
  return `${p.name} Bookings and Liability Waivers in ${s.state}`;
}
export function platformStateSubtitle(p: IntegrationPlatform, s: StateWaiverLawPage) {
  return p.status === "unavailable" ? `Collecting signed waivers from ${p.name} guests in ${s.state}` : `Sending waiver requests for ${p.name} bookings in ${s.state}`;
}
export function platformStateDescription(p: IntegrationPlatform, s: StateWaiverLawPage) {
  return `Using ${p.name} in ${s.state}? How waiver requests reach your guests, what ${s.state} courts look for in a waiver, and the limits of the ${p.name} route. Not legal advice.`;
}
export function platformStateIntro(p: IntegrationPlatform, s: StateWaiverLawPage) {
  const enf =
    s.enforceability === "strong"
      ? `${s.state} courts generally uphold clearly written liability waivers for ordinary negligence.`
      : s.enforceability === "moderate"
      ? `${s.state} courts enforce liability waivers when the language is clear and conspicuous, so wording and proof of signature both matter.`
      : `${s.state} is a harder state for waivers, so the wording of your document and your proof of signature matter more.`;
  return `${enf} ${platformHow(p)} RentalWaivers sends the waiver you wrote; it does not adapt the wording to ${s.state} law, so have a ${s.state} attorney review your template.`;
}
export function platformStateFaq(p: IntegrationPlatform, s: StateWaiverLawPage) {
  return [
    {
      question: `Are liability waivers enforceable in ${s.state}?`,
      answer: `${s.state} treats waivers as ${s.enforceability === "strong" ? "generally enforceable for ordinary negligence when clearly written" : s.enforceability === "moderate" ? "enforceable when the release language is clear, conspicuous and specific" : "difficult to enforce, with meaningful limits courts apply"}. A waiver generally does not cover gross negligence or willful misconduct. This is general information, not legal advice.`,
    },
    { question: `Does RentalWaivers send waivers for ${p.name} bookings automatically?`, answer: platformHow(p) },
    { question: `Does RentalWaivers write ${s.state}-specific legal wording for me?`, answer: `No. You choose or write the waiver template. RentalWaivers delivers it, records the signature and stores the signed PDF.` },
    { question: `Is an electronic signature valid in ${s.state}?`, answer: `Electronic signatures are recognised under the federal E-SIGN Act and state electronic-transaction laws. RentalWaivers records each signature with a timestamp, IP address and device details.` },
    { question: `What does it cost?`, answer: INTEGRATION_PRICING_LINE },
  ];
}
