import { z } from "npm:zod@^3.25.76";
import { ESIGN_COST, ESIGN_FIELD_TYPES, ESIGN_MAX_BYTES, ESIGN_MAX_FIELDS, ESIGN_MAX_PAGES, ESIGN_MAX_RECIPIENTS, type EsignPage } from "./policy.ts";

export interface RoutineResult { outcome: string; reason?: string; status?: string; storage_key?: string | null }

export interface Deps {
  cors: Record<string, string>;
  getUserId(token: string): Promise<string | null>;
  getOrgId(userId: string): Promise<string | null>;
  /** ready=false until the database change is approved; enabled is this organization's switch. */
  status(orgId: string): Promise<{ ready: boolean; enabled: boolean; sending?: boolean; credits: number; unlimited?: boolean }>;
  send(userId: string, orgId: string, requestId: string): Promise<RoutineResult & { email_pending?: boolean }>;
  voidRequest(userId: string, orgId: string, requestId: string, reason: string): Promise<RoutineResult>;
  guest(action: string, token: string, values: Record<string, unknown>, consent: boolean, reason: string, ip: string, agent: string): Promise<{ outcome: string; [key: string]: unknown }>;
  inspectPdf(bytes: Uint8Array): Promise<EsignPage[]>;
  sha256(bytes: Uint8Array): Promise<string>;
  requestStatus(orgId: string, requestId: string): Promise<{ exists: boolean; ownedByOrg: boolean; status: string | null }>;
  store(key: string, bytes: Uint8Array): Promise<void>;
  remove(key: string): Promise<void>;
  saveDraft(userId: string, orgId: string, requestId: string, data: Record<string, unknown>): Promise<RoutineResult>;
  deleteDraft(userId: string, orgId: string, requestId: string): Promise<RoutineResult>;
  list(orgId: string): Promise<unknown[]>;
  /** One request with its recipients, fields and activity; source files require a separate authenticated read. */
  get(orgId: string, requestId: string): Promise<unknown | null>;
  document(orgId: string, requestId: string): Promise<Blob | null>;
  /** Signing links, resends, templates and automatic field placement. Always scoped to the caller's organization. */
  more?(userId: string, orgId: string, body: MoreBody, credits: number): Promise<{ status: number; body: unknown }>;
}
export type MoreBody = Extract<z.infer<typeof Body>, { action: "links" | "remind" | "template_save" | "template_list" | "template_use" | "template_delete" | "auto_fields" }>;

const uuid = z.string().uuid();
const fraction = z.number().finite().min(0).max(1);
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("status") }),
  z.object({ action: z.literal("list") }),
  z.object({ action: z.literal("get"), request_id: uuid }),
  z.object({ action: z.literal("document"), request_id: uuid }),
  z.object({ action: z.literal("delete_draft"), request_id: uuid }),
  z.object({ action: z.literal("send"), request_id: uuid }),
  z.object({ action: z.literal("void"), request_id: uuid, reason: z.string().trim().max(500).default("") }),
  z.object({ action: z.literal("links"), request_id: uuid }),
  z.object({ action: z.literal("remind"), request_id: uuid, recipient_id: uuid.optional() }),
  z.object({ action: z.literal("template_save"), request_id: uuid, name: z.string().trim().max(200).optional().default("") }),
  z.object({ action: z.literal("template_list") }),
  z.object({ action: z.literal("template_use"), template_id: uuid, request_id: uuid }),
  z.object({ action: z.literal("template_delete"), template_id: uuid }),
  z.object({
    action: z.literal("auto_fields"), request_id: uuid,
    pages: z.array(z.object({
      page: z.number().int().min(1).max(ESIGN_MAX_PAGES),
      segments: z.array(z.object({ id: z.number().int().min(0), kind: z.enum(["text", "blank", "box"]), text: z.string().max(160), x: fraction, y: fraction, w: fraction, h: fraction })).max(1500),
    })).min(1).max(ESIGN_MAX_PAGES),
  }),
  z.object({ action: z.literal("recipient_open"), token: uuid }),
  z.object({ action: z.literal("recipient_sign"), token: uuid, values: z.record(z.unknown()), consent: z.boolean() }),
  z.object({ action: z.literal("recipient_decline"), token: uuid, reason: z.string().trim().max(500).default("") }),
  z.object({
    action: z.literal("save"),
    request_id: uuid,
    title: z.string().trim().min(1).max(200),
    signing_order: z.enum(["parallel", "sequential"]),
    message: z.string().trim().max(2000).optional().default(""),
    expires_in_days: z.number().int().min(1).max(90),
    recipients: z.array(z.object({ id: uuid, name: z.string().trim().max(120), email: z.string().trim().max(254) })).max(ESIGN_MAX_RECIPIENTS),
    fields: z.array(z.object({
      id: uuid, recipient_id: uuid, page: z.number().int().min(1).max(ESIGN_MAX_PAGES), type: z.enum(ESIGN_FIELD_TYPES),
      x: fraction, y: fraction, w: fraction, h: fraction, required: z.boolean(), label: z.string().trim().max(80).optional().default(""),
    })).max(ESIGN_MAX_FIELDS),
  }),
]);

const PDF_MESSAGES: Record<string, string> = {
  not_pdf: "That file isn't a PDF. Save or export it as a PDF and try again.",
  protected: "That PDF is password-protected. Remove the password and upload it again.",
  corrupt: "We couldn't read that PDF — it may be damaged. Try exporting it again.",
  too_many_pages: `That PDF has more than ${ESIGN_MAX_PAGES} pages.`,
};
const SAVE_MESSAGES: Record<string, [string, number]> = {
  forbidden: ["This account can't use E-Signatures.", 403],
  no_wallet: ["This account can't use E-Signatures.", 403],
  disabled: ["E-Signatures isn't switched on for your account yet.", 403],
  locked: ["This request has already been sent and can't be changed.", 409],
  draft_limit: ["You have 25 unfinished drafts. Send or delete one before starting another.", 409],
  invalid: ["Some details couldn't be saved. Check each recipient's name and email and try again.", 400],
  incomplete: ["Add your PDF, recipients, and a required signature field for each person.", 400],
  insufficient_credits: ["You need 5 credits to send this waiver.", 402],
  outstanding_limit: ["You already have 50 waivers awaiting signature.", 429],
  rate_limited: ["You've reached the sending limit. Please try again later.", 429],
  email_suppressed: ["A recipient cannot receive app emails. Use another address they have authorized.", 409],
  not_found: ["We couldn't find that waiver.", 404],
};

export function createHandler(deps: Deps) {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...deps.cors, "Content-Type": "application/json", "X-Robots-Tag": "noindex, nofollow, noarchive" } });
  const fail = (code: string, table: Record<string, [string, number]>) => {
    const [error, status] = table[code] ?? ["Something went wrong. Nothing was charged.", 500];
    return json({ error, code }, status);
  };

  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: deps.cors });
    if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

    const isUpload = (req.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data");
    let body: z.infer<typeof Body> | null = null;
    if (!isUpload) {
      const text = await req.text();
      if (text.length > 1600000) return json({ error: "The signing details are too large.", code: "too_large" }, 413);
      let raw: unknown; try { raw = JSON.parse(text); } catch { return json({ error: "Invalid request", code: "invalid" }, 400); }
      const parsed = Body.safeParse(raw);
      if (!parsed.success) return json({ error: "Some details are missing or too long.", code: "invalid" }, 400);
      body = parsed.data;
      if (body.action === "recipient_open" || body.action === "recipient_sign" || body.action === "recipient_decline") {
        const result = await deps.guest(body.action, body.token, "values" in body ? body.values : {}, "consent" in body && body.consent,
          "reason" in body ? body.reason : "", (req.headers.get("x-forwarded-for")?.split(",")[0] ?? "").trim().slice(0,64), (req.headers.get("user-agent") ?? "").slice(0,400));
        const invalid = ["not_found", "unavailable"].includes(result.outcome);
        const signingError = body.action === "recipient_sign" && !["signed", "completed", "already_signed"].includes(result.outcome);
        return json(invalid ? { ...result, error: "This signing link is invalid or unavailable. Contact the rental operator." } : result, invalid ? 404 : signingError ? 409 : 200);
      }
    }

    // Nobody reaches storage or the database without being a signed-in member of an organization.
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    const userId = token ? await deps.getUserId(token) : null;
    if (!userId) return json({ error: "Please sign in again.", code: "unauthorized" }, 401);
    const orgId = await deps.getOrgId(userId);
    if (!orgId) return json({ error: "Finish setting up your business first.", code: "no_organization" }, 403);
    const state = await deps.status(orgId);

    if (isUpload) {
      if (!state.ready || !state.enabled) return fail("disabled", SAVE_MESSAGES);
      const form = await req.formData().catch(() => null);
      const file = form?.get("file");
      const requestId = uuid.safeParse(form?.get("request_id"));
      if (!(file instanceof File) || !requestId.success) return json({ error: "Choose a PDF to upload.", code: "invalid" }, 400);
      if (file.size > ESIGN_MAX_BYTES) return json({ error: "That PDF is larger than 25 MB.", code: "too_large" }, 413);
      if (file.size === 0) return json({ error: PDF_MESSAGES.corrupt, code: "corrupt" }, 400);
      // The document of a sent request can never be replaced, and one organization can never write into another's request.
      const existing = await deps.requestStatus(orgId, requestId.data);
      if (existing.exists && !existing.ownedByOrg) return fail("forbidden", SAVE_MESSAGES);
      if (existing.exists && existing.status !== "draft") return fail("locked", SAVE_MESSAGES);

      const bytes = new Uint8Array(await file.arrayBuffer());
      let pages: EsignPage[];
      try {
        pages = await deps.inspectPdf(bytes);       // judged by its content, not its name or declared type
      } catch (err) {
        const code = (err as { code?: string }).code ?? "corrupt";
        return json({ error: PDF_MESSAGES[code] ?? PDF_MESSAGES.corrupt, code }, 400);
      }
      const hash = await deps.sha256(bytes);
      const key = `${orgId}/${requestId.data}/source-${hash}.pdf`;
      await deps.store(key, bytes);
      const title = String(form?.get("title") ?? "").trim().slice(0, 200) || file.name.replace(/\.pdf$/i, "").slice(0, 200) || "Untitled document";
      const saved = await deps.saveDraft(userId, orgId, requestId.data, {
        ...(existing.exists ? {} : { title }),
        source: { storage_key: key, sha256: hash, size: bytes.byteLength, pages },
      });
      if (saved.outcome !== "saved") {
        if (!existing.exists) await deps.remove(key).catch(() => undefined);   // no draft was created: leave nothing behind
        return fail(saved.outcome, SAVE_MESSAGES);
      }
      return json({ request_id: requestId.data, title, pages, size: bytes.byteLength });
    }

    if (!body) return json({ error: "Invalid request", code: "invalid" }, 400);

    const summary = { ready: state.ready, enabled: state.ready && state.enabled, sending: state.ready && state.enabled && state.sending === true, cost: ESIGN_COST, credits: state.credits, unlimited: state.unlimited === true };
    if (body.action === "status") return json(summary);
    if (!summary.enabled) return fail("disabled", SAVE_MESSAGES);

    switch (body.action) {
      case "send": {
        if (!summary.sending) return fail("disabled", SAVE_MESSAGES);
        const result = await deps.send(userId, orgId, body.request_id);
        return ["sent", "duplicate"].includes(result.outcome) ? json({ sent: true, status: result.status, email_pending: result.email_pending === true }) : fail(result.outcome, SAVE_MESSAGES);
      }
      case "void": {
        const result = await deps.voidRequest(userId, orgId, body.request_id, body.reason);
        return ["voided", "unchanged"].includes(result.outcome) ? json(result) : fail(result.outcome, SAVE_MESSAGES);
      }
      case "list":
        return json({ requests: await deps.list(orgId), ...summary });
      case "document": {
        const file = await deps.document(orgId, body.request_id);
        if (!file) return json({ error: "We couldn't find that document.", code: "not_found" }, 404);
        return new Response(file, { headers: { ...deps.cors, "Content-Type": "application/pdf", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow, noarchive" } });
      }
      case "get": {
        const found = await deps.get(orgId, body.request_id);
        return found ? json(found) : json({ error: "We couldn't find that request.", code: "not_found" }, 404);
      }
      case "delete_draft": {
        const result = await deps.deleteDraft(userId, orgId, body.request_id);
        if (result.outcome === "not_found") return json({ error: "We couldn't find that draft.", code: "not_found" }, 404);
        if (result.outcome !== "deleted") return fail(result.outcome, SAVE_MESSAGES);
        if (result.storage_key) await deps.remove(result.storage_key).catch((e) => console.error("esign draft file removal failed", e));
        return json({ deleted: true });
      }
      case "links": case "remind": case "template_save": case "template_list": case "template_use": case "template_delete": case "auto_fields": {
        if (!deps.more) return fail("disabled", SAVE_MESSAGES);
        const result = await deps.more(userId, orgId, body, state.credits);
        return json(result.body, result.status);
      }
      case "save": {
        const { action: _action, request_id, ...data } = body;
        const result = await deps.saveDraft(userId, orgId, request_id, data);
        return result.outcome === "saved" ? json({ saved: true }) : fail(result.outcome, SAVE_MESSAGES);
      }
    }
  };
}
