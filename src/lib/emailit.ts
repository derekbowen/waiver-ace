export const EMAILIT_SCRIPT_URL = "https://js.emailit.com/js/76b1b2aa-8dd0-40c5-97e3-b1a62912eb6d/emailit.js";
// Public token of the live "RentalWaivers website signup" embed form in Emailit.
export const EMAILIT_SIGNUP_FORM_TOKEN = "b7f39765ce05fda56db9f6fd99a956714fc8e87eb2c3b313";
export const EMAILIT_CHOICE_KEY = "rw_emailit_marketing_consent";
export const EMAILIT_CONSENT_EVENT = "rw-emailit-consent-changed";

// Positive allowlist: unknown, account, document and guest URLs stay excluded.
const EXACT = new Set(["/", "/industries", "/waiver-templates", "/waiver-laws", "/blog", "/compare", "/pricing-info", "/integrations", "/waiver-software", "/rental-waiver-software", "/cheapest-waiver-software", "/contract-scanner-info", "/qr-code-waivers", "/ios-app", "/ai-agents"]);
const PREFIXES = ["/p/", "/industries/", "/waiver-templates/", "/waiver-laws/", "/blog/", "/alternatives/", "/waivers/", "/integrations/"];
export function isEmailitPage(path: string): boolean {
  return EXACT.has(path) || PREFIXES.some(prefix => path.startsWith(prefix));
}
export function emailitChoice(): "granted" | "denied" | null {
  try {
    const choice = localStorage.getItem(EMAILIT_CHOICE_KEY);
    return choice === "granted" || choice === "denied" ? choice : null;
  } catch { return null; }
}
/** The signup block is offered wherever Emailit may run; a browser privacy signal or the native app hides it. */
export function showsEmailitSignup(path: string, native: boolean, privacySignal: boolean): boolean {
  return isEmailitPage(path) && !native && !privacySignal;
}
export function canLoadEmailit(path: string, native: boolean, privacySignal: boolean): boolean {
  return isEmailitPage(path) && !native && !privacySignal && emailitChoice() === "granted";
}
export function saveEmailitChoice(choice: "granted" | "denied") {
  try { localStorage.setItem(EMAILIT_CHOICE_KEY, choice); } catch { /* Fail closed. */ }
  window.dispatchEvent(new Event(EMAILIT_CONSENT_EVENT));
}

let started = false;
export function emailitStarted() { return started; }
export function loadEmailit() {
  if (started) return;
  started = true;
  const script = document.createElement("script");
  script.src = EMAILIT_SCRIPT_URL;
  script.async = true;
  script.dataset.emailitLoader = "";
  document.head.appendChild(script);
}
// ---- Our own signup field (popup and footer). Nothing from Emailit loads; the address is sent only when the visitor submits. ----
export const SIGNUP_POPUP_KEY = "rw_signup_popup";
export const SIGNUP_POPUP_DELAY_MS = 8000;
const SIGNUP_POPUP_REST_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * The popup appears once on public marketing pages for signed-out web visitors, only after they have
 * answered the cookie notice (so two overlays never stack), and stays away for 30 days once seen and
 * for good once they subscribe.
 */
export function signupPopupDue(o: { path: string; native: boolean; privacySignal: boolean; signedIn: boolean; cookieAnswered: boolean; stored: string | null; now: number }): boolean {
  if (!showsEmailitSignup(o.path, o.native, o.privacySignal) || o.signedIn || !o.cookieAnswered) return false;
  if (o.stored === "subscribed") return false;
  const seen = Number(o.stored);
  return !(Number.isFinite(seen) && seen > 0 && o.now - seen < SIGNUP_POPUP_REST_MS);
}
export function signupPopupState(): string | null {
  try { return localStorage.getItem(SIGNUP_POPUP_KEY); } catch { return "subscribed"; /* storage blocked: never nag */ }
}
export function rememberSignupPopup(value: "subscribed" | number) {
  try { localStorage.setItem(SIGNUP_POPUP_KEY, String(value)); } catch { /* ignore */ }
}

export const isSignupEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim()) && email.trim().length <= 254;

/** Sends one signup to the live Emailit form, in the shape Emailit's own form uses; its rule adds the address to the list. */
export async function submitEmailSignup(email: string, openedAt: number, trap: string): Promise<"ok" | "invalid" | "failed"> {
  if (!isSignupEmail(email)) return "invalid";
  try {
    const response = await fetch(`https://api.emailit.com/public/v1/forms/${EMAILIT_SIGNUP_FORM_TOKEN}/submissions`, {
      method: "POST",
      credentials: "omit",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        submission_id: crypto.randomUUID(),
        variant: "control",
        payload: { email: email.trim() },
        final: true,
        meta: {
          url: window.location.origin + window.location.pathname, // no query string: campaign and referral codes stay here
          embed_version: "1.0.0",
          elapsed_ms: Date.now() - openedAt,
          device: window.matchMedia("(max-width: 767px)").matches ? "mobile" : "desktop",
          hp: trap,
        },
      }),
    });
    if (response.ok) return "ok";
    return response.status === 422 ? "invalid" : "failed";
  } catch { return "failed"; }
}
