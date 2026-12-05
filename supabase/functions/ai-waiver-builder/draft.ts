// Turns a few business answers into a structured waiver draft. No network or database code here,
// so the rules below can be tested on their own.

/** Credits for every AI-generated waiver after an account's first, which is free. */
export const AI_WAIVER_COST = 20;

export interface DraftOptions {
  minors: boolean;
  equipment: boolean;
  photoConsent: boolean;
  weather: boolean;
  medical: boolean;
}

export interface DraftInput {
  businessName: string;
  businessType: string;
  state: string;
  activities: string;
  options: DraftOptions;
}

export interface WaiverDraft {
  name: string;
  body: string;
  allow_minors: boolean;
  sections: { kind: string; heading: string }[];
}

export class DraftError extends Error {}

export const SECTION_KINDS = [
  "activity_description", "assumption_of_risk", "release", "indemnification", "rules_and_conduct",
  "equipment_and_damage", "medical", "minors_and_guardian", "photo_media_consent", "weather_and_cancellation",
  "governing_law", "severability", "other",
] as const;
type Kind = (typeof SECTION_KINDS)[number];

const REQUIRED: Kind[] = ["assumption_of_risk", "release", "governing_law"];
/** Guest-level blanks the signing page fills in. Anything else the model invents is removed. */
const MERGE_FIELDS = ["customer_name", "date", "rental_date", "minor_names"];

export const DRAFT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["template_name", "sections"],
  properties: {
    template_name: { type: "string", description: "Short name for this waiver, e.g. 'Kayak Rental Liability Waiver'. No business name." },
    sections: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "heading", "body"],
        properties: {
          kind: { type: "string", enum: [...SECTION_KINDS] },
          heading: { type: "string", description: "Short heading in capitals, without a number." },
          body: { type: "string", description: "Plain-English text of the section. No markdown." },
        },
      },
    },
  },
} as const;

export const INSTRUCTIONS = `You draft plain-English liability waiver and release documents for U.S. rental, recreation and activity businesses.

Rules:
- Write for the specific business described. Name the real hazards of its activities instead of generic "all activities involve risk" language.
- Return separate sections. Always include kinds assumption_of_risk, release, indemnification, rules_and_conduct, governing_law and severability. Add the optional kinds only when the request asks for them.
- governing_law names the state given.
- Write the business name and state out in full. The only blanks you may use, exactly as written, are {{customer_name}}, {{date}}, {{rental_date}} and {{minor_names}}.
- minors_and_guardian must have the signing parent or legal guardian confirm their authority and consent for {{minor_names}}.
- photo_media_consent must be worded so the participant can decline by telling staff before the activity.
- Never say the document waives gross negligence, recklessness, intentional misconduct or any duty the law does not allow to be waived.
- Never say or imply the document is guaranteed, court-tested or legally enforceable, and never cite statutes or case law.
- Do not write a signature block, a title or a disclaimer; those are added separately.
- Each section body is 40 to 160 words. No markdown, no bullet symbols.`;

export function buildPrompt(input: DraftInput): string {
  const o = input.options;
  return [
    `Business name: ${input.businessName}`,
    `Type of business: ${input.businessType}`,
    `State: ${input.state}`,
    input.activities ? `What guests do / what is rented: ${input.activities}` : "",
    o.minors
      ? "Minors take part: include minors_and_guardian."
      : "Adults only: do not include minors_and_guardian; state in rules_and_conduct that participants must be 18 or older.",
    o.equipment ? "Guests use the business's equipment or property: include equipment_and_damage." : "",
    o.medical ? "Include medical (fitness to participate and emergency treatment authorization)." : "",
    o.photoConsent ? "Include photo_media_consent." : "Do not include photo_media_consent.",
    o.weather ? "Include weather_and_cancellation." : "",
    "Draft the sections now.",
  ].filter(Boolean).join("\n");
}

const clean = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b-\u001f]/g, " ").replace(/[ \t]+/g, " ").trim().slice(0, max) : "";

function tidyBody(text: string): string {
  // Drop any blank the signing page cannot fill, and any sentence promising enforceability.
  const fields = text.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_m, name: string) =>
    MERGE_FIELDS.includes(name.toLowerCase()) ? `{{${name.toLowerCase()}}}` : "__________");
  return fields
    .split(/(?<=[.!?])\s+/)
    .filter((s) => !/(guarantee|court[- ]tested|fully enforceable|legally enforceable|will be upheld)/i.test(s))
    .join(" ")
    .trim();
}

/** Validates what the model returned and builds the waiver text the editor loads. */
export function assembleDraft(raw: unknown, input: DraftInput): WaiverDraft {
  const data = raw as { template_name?: unknown; sections?: unknown };
  if (!data || !Array.isArray(data.sections)) throw new DraftError("The draft came back in an unexpected shape");

  const sections = data.sections
    .map((s: any) => ({
      kind: SECTION_KINDS.includes(s?.kind) ? (s.kind as Kind) : ("other" as Kind),
      heading: clean(s?.heading, 80).replace(/^\d+[.)]\s*/, "").toUpperCase(),
      body: tidyBody(clean(s?.body, 3000)),
    }))
    .filter((s) => s.heading && s.body.length >= 40)
    .filter((s) => input.options.minors || s.kind !== "minors_and_guardian")
    .filter((s) => input.options.photoConsent || s.kind !== "photo_media_consent")
    .slice(0, 14);

  for (const kind of REQUIRED) {
    if (!sections.some((s) => s.kind === kind)) throw new DraftError(`The draft is missing its ${kind} section`);
  }
  if (input.options.minors && !sections.some((s) => s.kind === "minors_and_guardian")) {
    throw new DraftError("The draft is missing its guardian section");
  }

  const name = clean(data.template_name, 90) || `${input.businessType} Liability Waiver`;
  const numbered = sections.map((s, i) => `${i + 1}. ${s.heading}\n${s.body}`);
  const body = [
    `${name.toUpperCase()}\n${input.businessName}`,
    `Participant: {{customer_name}}\nDate: {{date}}`,
    ...numbered,
    `${sections.length + 1}. ACKNOWLEDGMENT AND SIGNATURE\nI have read this entire document, I understand it, and I am signing it voluntarily. I understand that I am giving up certain legal rights by signing.`,
  ].join("\n\n");

  return {
    name,
    body,
    allow_minors: input.options.minors,
    sections: sections.map((s) => ({ kind: s.kind, heading: s.heading })),
  };
}
