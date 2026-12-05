// GTM / dataLayer conversion tracking events


function push(event: string, data?: Record<string, unknown>) {
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ event, ...data });
}

/** Signup initiation: the registration form was opened */
export function trackSignUpStarted(attribution: Record<string, string> = {}) {
  push("sign_up_started", { ...attribution });
}

/** Registration completed (email or OAuth) */
export function trackSignUp(method: string, attribution: Record<string, string> = {}) {
  push("sign_up", { method, ...attribution });
}

/** User signs in */
export function trackSignIn(method: string) {
  push("sign_in", { method });
}

/** First waiver sent by a new user */
export function trackFirstWaiverSent() {
  push("first_waiver_sent");
}

/** Waiver sent (any) */
export function trackWaiverSent(envelopeId: string) {
  push("waiver_sent", { envelope_id: envelopeId });
}

/** Waiver signed by a signer */
export function trackWaiverSigned(envelopeId: string) {
  push("waiver_signed", { envelope_id: envelopeId });
}

/** Confirmed credit purchase */
export function trackCreditPurchase(transactionId: string, credits: number) {
  push("credit_purchase", { transaction_id: transactionId, credits });
}

/** The account's first confirmed credit purchase */
export function trackFirstCreditPurchase(transactionId: string, credits: number) {
  push("first_credit_purchase", { transaction_id: transactionId, credits });
}

/** The account's first template */
export function trackFirstTemplateCreated(templateId: string) {
  push("first_template_created", { template_id: templateId });
}

/** The account's first completed waiver */
export function trackFirstWaiverCompleted(envelopeId: string) {
  push("first_waiver_completed", { envelope_id: envelopeId });
}

/** Template created */
export function trackTemplateCreated(templateId: string) {
  push("template_created", { template_id: templateId });
}

/** Page view (for SPA navigation) */
export function trackPageView(path: string, title: string) {
  push("virtual_page_view", { page_path: path, page_title: title });
}

/** AI waiver builder funnel: started, generated, failed, activated. */
export function trackAiWaiver(
  event: "ai_waiver_started" | "ai_waiver_generated" | "ai_waiver_failed" | "ai_waiver_activated",
  data: Record<string, unknown> = {},
) {
  push(event, data);
}
