import { supabase } from "@/integrations/supabase/client";
import {
  ESIGN_COST, ESIGN_CONSENT, ESIGN_DEFAULT_EXPIRY_DAYS, ESIGN_MAX_BYTES, ESIGN_MAX_FIELDS, ESIGN_MAX_RECIPIENTS,
  type EsignFieldType, type EsignPage,
} from "../../supabase/functions/_shared/esign/policy";

export { ESIGN_COST, ESIGN_CONSENT, ESIGN_DEFAULT_EXPIRY_DAYS, ESIGN_MAX_BYTES, ESIGN_MAX_FIELDS, ESIGN_MAX_RECIPIENTS };
export type { EsignFieldType, EsignPage };

export interface EsignRecipient { id: string; name: string; email: string }
/** A field's box as fractions (0–1) of the page as displayed, from its top-left corner: the same on every screen, zoom and device. */
export interface EsignBox { x: number; y: number; w: number; h: number }
export interface EsignField extends EsignBox {
  id: string;
  recipient_id: string;
  page: number;          // 1-based
  type: EsignFieldType;
  required: boolean;
  label: string;
}
export type EsignStatus = "draft" | "sent" | "partially_signed" | "completed" | "declined" | "expired" | "voided";
export interface EsignRequestSummary {
  id: string; title: string; status: EsignStatus; signing_order: "parallel" | "sequential"; message: string | null;
  expires_in_days: number; page_count: number | null; pages: EsignPage[] | null;
  created_at: string; sent_at: string | null; completed_at: string | null; expires_at: string | null;
  esign_recipients: { id: string; name: string; email: string; sign_order: number; status: string; signed_at: string | null }[];
}
export interface EsignState { ready: boolean; enabled: boolean; sending: boolean; cost: number; credits: number }

export const ESIGN_STATUSES: { value: EsignStatus; label: string }[] = [
  { value: "draft", label: "Drafts" },
  { value: "sent", label: "Awaiting signatures" },
  { value: "partially_signed", label: "Partially signed" },
  { value: "completed", label: "Completed" },
  { value: "declined", label: "Declined" },
  { value: "expired", label: "Expired" },
  { value: "voided", label: "Voided" },
];
export const ESIGN_STATUS_LABEL: Record<EsignStatus, string> = {
  draft: "Draft", sent: "Awaiting signatures", partially_signed: "Partially signed", completed: "Completed",
  declined: "Declined", expired: "Expired", voided: "Voided",
};

export const FIELD_KINDS: { type: EsignFieldType; label: string; width: number; height: number }[] = [
  // Starting sizes in PDF points (1/72 inch), so a signature box is the same physical size on any page.
  { type: "signature", label: "Signature", width: 180, height: 44 },
  { type: "initials", label: "Initials", width: 70, height: 40 },
  { type: "date_signed", label: "Date signed", width: 110, height: 24 },
  { type: "full_name", label: "Full name", width: 170, height: 24 },
  { type: "text", label: "Text", width: 170, height: 24 },
  { type: "checkbox", label: "Checkbox", width: 16, height: 16 },
];
export const fieldLabel = (type: EsignFieldType) => FIELD_KINDS.find((k) => k.type === type)?.label ?? type;

const MIN_SIZE = 0.012;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const round = (n: number) => Math.round(n * 1e5) / 1e5;

/** Size of a page as the reader sees it: a page rotated a quarter turn swaps width and height. */
export function displaySize(page: EsignPage): { width: number; height: number } {
  return page.rotation % 180 === 0 ? { width: page.width, height: page.height } : { width: page.height, height: page.width };
}

/** Keeps a box fully on the page and never smaller than a usable size. */
export function clampBox(box: EsignBox): EsignBox {
  const w = clamp(box.w, MIN_SIZE, 1);
  const h = clamp(box.h, MIN_SIZE, 1);
  return { x: round(clamp(box.x, 0, 1 - w)), y: round(clamp(box.y, 0, 1 - h)), w: round(w), h: round(h) };
}

/** A new field centred on the given point (fractions of the displayed page). */
export function createField(type: EsignFieldType, recipientId: string, pageNumber: number, page: EsignPage, at: { x: number; y: number }, id: string = crypto.randomUUID()): EsignField {
  const kind = FIELD_KINDS.find((k) => k.type === type) ?? FIELD_KINDS[0];
  const size = displaySize(page);
  const w = kind.width / size.width;
  const h = kind.height / size.height;
  return { id, recipient_id: recipientId, page: pageNumber, type, required: true, label: "", ...clampBox({ x: at.x - w / 2, y: at.y - h / 2, w, h }) };
}

export const moveBox = (box: EsignBox, dx: number, dy: number): EsignBox => clampBox({ ...box, x: box.x + dx, y: box.y + dy });
export function resizeBox(box: EsignBox, dw: number, dh: number): EsignBox {
  // Growing stops at the page edge instead of pushing the box sideways.
  return clampBox({ ...box, w: clamp(box.w + dw, MIN_SIZE, 1 - box.x), h: clamp(box.h + dh, MIN_SIZE, 1 - box.y) });
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const normalizeEmail = (email: string) => email.trim().toLowerCase();

/** Everything still stopping the recipients step, in the words shown to the sender. */
export function recipientProblems(recipients: EsignRecipient[]): string[] {
  const problems: string[] = [];
  if (recipients.length === 0) problems.push("Add at least one recipient.");
  if (recipients.length > ESIGN_MAX_RECIPIENTS) problems.push(`A request can have up to ${ESIGN_MAX_RECIPIENTS} recipients.`);
  recipients.forEach((r, i) => {
    if (!r.name.trim()) problems.push(`Recipient ${i + 1} needs a full name.`);
    if (!EMAIL.test(r.email.trim())) problems.push(`Recipient ${i + 1} needs a valid email address.`);
  });
  const emails = recipients.map((r) => normalizeEmail(r.email)).filter(Boolean);
  if (new Set(emails).size !== emails.length) problems.push("Each recipient needs a different email address.");
  return problems;
}

/** Every signing recipient must have at least one required signature field before a request can be sent. */
export function fieldProblems(recipients: EsignRecipient[], fields: EsignField[]): string[] {
  return recipients
    .filter((r) => !fields.some((f) => f.recipient_id === r.id && f.type === "signature" && f.required))
    .map((r) => `${r.name.trim() || "A recipient"} needs a required signature field.`);
}

export function canAffordEsign(state: Pick<EsignState, "credits" | "cost">): boolean {
  return state.credits >= state.cost;
}

/** Drops fields that point at a removed recipient or a page the document no longer has. */
export function pruneFields(fields: EsignField[], recipients: EsignRecipient[], pageCount: number): EsignField[] {
  const ids = new Set(recipients.map((r) => r.id));
  return fields.filter((f) => ids.has(f.recipient_id) && f.page <= pageCount);
}

export class EsignError extends Error {
  constructor(message: string, public code: string) { super(message); }
}

async function call<T>(body: Record<string, unknown> | FormData): Promise<T> {
  const { data, error } = await supabase.functions.invoke("esign", { body });
  if (!error) return data as T;
  const response = (error as { context?: Response }).context;
  const detail = response && typeof response.json === "function" ? await response.json().catch(() => null) : null;
  throw new EsignError(detail?.error || "We couldn't reach E-Signatures. Check your connection and try again.", detail?.code || "network");
}

const OFF: EsignState = { ready: false, enabled: false, sending: false, cost: ESIGN_COST, credits: 0 };
export async function fetchEsignState(): Promise<EsignState> {
  try { return await call<EsignState>({ action: "status" }); } catch { return OFF; }
}
export const listEsignRequests = () => call<EsignState & { requests: EsignRequestSummary[] }>({ action: "list" });
export const getEsignRequest = (id: string) =>
  call<{ request: EsignRequestSummary & { esign_fields: EsignField[]; esign_events?: { event_type: string; created_at: string }[] }; document_url: string | null; final_url: string | null; emails: {kind: string; status: string}[] }>({ action: "get", request_id: id });
export const sendEsignRequest = (id: string) => call<{sent: boolean; email_pending: boolean}>({ action: "send", request_id: id });
export const voidEsignRequest = (id: string) => call<{outcome: string}>({ action: "void", request_id: id, reason: "Voided by rental operator" });
export interface RecipientWaiver {
  outcome: string; title?: string; org_name?: string; message?: string; expires_at?: string;
  recipient?: {id: string; name: string; email: string}; fields: EsignField[]; pages: EsignPage[];
  document_url: string | null; final_url: string | null;
}
export const getRecipientWaiver = (token: string) => call<RecipientWaiver>({action:"recipient_open", token});
export async function signRecipientWaiver(token: string, values: Record<string, unknown>) {
  const result = await call<{outcome: string}>({action:"recipient_sign", token, values, consent: true});
  if (!["signed","completed","already_signed"].includes(result.outcome)) throw new EsignError("Check every required field and try again.",result.outcome);
  return result;
}
export const declineRecipientWaiver = (token: string, reason: string) => call<{outcome: string}>({action:"recipient_decline",token,reason});
export const deleteEsignDraft = (id: string) => call<{ deleted: true }>({ action: "delete_draft", request_id: id });
export function uploadEsignPdf(requestId: string, file: File) {
  const form = new FormData();
  form.set("request_id", requestId);
  form.set("file", file);
  return call<{ request_id: string; title: string; pages: EsignPage[]; size: number }>(form);
}
export interface EsignDraft {
  title: string; signing_order: "parallel" | "sequential"; message: string; expires_in_days: number;
  recipients: EsignRecipient[]; fields: EsignField[];
}
export const saveEsignDraft = (id: string, draft: EsignDraft) =>
  call<{ saved: true }>({
    action: "save", request_id: id, ...draft,
    recipients: draft.recipients.map((r) => ({ id: r.id, name: r.name.trim(), email: normalizeEmail(r.email) })),
  });

/** Whether this account's menu should show E-Signatures: a cheap read of the organization's own switch. */
export async function isEsignEnabled(): Promise<boolean> {
  // The table only exists once the database change is approved; until then this quietly reports "off".
  const { data, error } = await (supabase as unknown as { from: (t: string) => { select: (c: string) => { maybeSingle: () => Promise<{ data: { enabled?: boolean } | null; error: unknown }> } } })
    .from("esign_settings").select("enabled").maybeSingle();
  return !error && data?.enabled === true;
}
