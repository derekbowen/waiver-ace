// Single source for E-Signature prices and limits, shared by the server function and the app screens.
export const ESIGN_COST = 5;                         // credits held at send, kept only when everyone has signed
export const ESIGN_MAX_RECIPIENTS = 3;
export const ESIGN_MAX_BYTES = 25 * 1024 * 1024;     // same ceiling as existing document uploads
export const ESIGN_MAX_PAGES = 200;
export const ESIGN_MAX_FIELDS = 200;
export const ESIGN_DEFAULT_EXPIRY_DAYS = 14;
export const ESIGN_BUCKET = "esign-documents";
export const ESIGN_CONSENT = "I have reviewed the complete waiver, agree to use electronic records and signatures, and intend my signature to be legally binding.";
export const ESIGN_FIELD_TYPES = ["signature", "initials", "date_signed", "full_name", "text", "checkbox"] as const;
export type EsignFieldType = (typeof ESIGN_FIELD_TYPES)[number];

export interface EsignPage { width: number; height: number; rotation: number }

/** True when the bytes start like a PDF, whatever the file is called. */
export function looksLikePdf(bytes: Uint8Array): boolean {
  // "%PDF-" may be preceded by a few junk bytes in real-world files; the spec allows it within the first 1024.
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 1024));
  return head.includes("%PDF-");
}
export const ESIGN_AUTOFILL_COST = 10;               // credits for one automatic field placement, charged only when fields were placed
