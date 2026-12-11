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