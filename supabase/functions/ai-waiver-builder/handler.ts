import { z } from "npm:zod@^3.25.76";
import { AI_WAIVER_COST, assembleDraft, type DraftInput, type WaiverDraft } from "./draft.ts";

export interface BeginResult {
  outcome: "started" | "duplicate" | "forbidden" | "no_wallet" | "rate_limited" | "insufficient_credits";
  status?: "started" | "completed" | "failed";
  is_free?: boolean;
  credits_charged?: number;
  new_balance?: number;
  result?: WaiverDraft | null;
}

export interface Deps {
  cors: Record<string, string>;
  getUserId(token: string): Promise<string | null>;
  getOrg(userId: string): Promise<{ id: string; name: string } | null>;
  /** ready=false until the credit-safety routines exist in the database. */
  status(orgId: string): Promise<{ ready: boolean; freeAvailable: boolean; credits: number }>;
  begin(requestId: string, orgId: string, userId: string, cost: number): Promise<BeginResult>;
  finish(requestId: string, success: boolean, result: WaiverDraft | null): Promise<void>;
  /** Calls the model and returns its raw structured output. Throws when no usable draft came back. */
  draft(input: DraftInput): Promise<unknown>;
}

const text = (max: number) => z.string().trim().min(1).max(max);
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("status") }),
  z.object({
    action: z.literal("generate"),
    request_id: z.string().uuid(),
    business_name: text(120),
    business_type: text(120),
    state: text(40),
    activities: z.string().trim().max(600).optional().default(""),
    options: z.object({
      minors: z.boolean(), equipment: z.boolean(), photo_consent: z.boolean(), weather: z.boolean(), medical: z.boolean(),
    }),
  }),
]);

export function createHandler(deps: Deps) {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...deps.cors, "Content-Type": "application/json" } });

  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: deps.cors });
    if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

    // Nobody reaches the model or the wallet without a signed-in member of an organization.
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    const userId = token ? await deps.getUserId(token) : null;
    if (!userId) return json({ error: "Please sign in again.", code: "unauthorized" }, 401);
    const org = await deps.getOrg(userId);
    if (!org) return json({ error: "Finish setting up your business first.", code: "no_organization" }, 403);

    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: "Please fill in every field.", code: "invalid", fields: parsed.error.flatten().fieldErrors }, 400);
    const body = parsed.data;

    const state = await deps.status(org.id);
    const summary = { ready: state.ready, free_available: state.freeAvailable, cost: AI_WAIVER_COST, credits: state.credits, business_name: org.name };
    if (body.action === "status") return json(summary);
    if (!state.ready) return json({ error: "The AI waiver builder isn't switched on yet.", code: "not_ready" }, 503);

    const input: DraftInput = {
      businessName: body.business_name,
      businessType: body.business_type,
      state: body.state,
      activities: body.activities,
      options: { minors: body.options.minors, equipment: body.options.equipment, photoConsent: body.options.photo_consent, weather: body.options.weather, medical: body.options.medical },
    };

    const started = await deps.begin(body.request_id, org.id, userId, AI_WAIVER_COST);
    switch (started.outcome) {
      case "forbidden":
      case "no_wallet":
        return json({ error: "This account can't generate waivers.", code: "forbidden" }, 403);
      case "rate_limited":
        return json({ error: "You've generated a lot of waivers in a short time. Please try again in an hour.", code: "rate_limited" }, 429);
      case "insufficient_credits":
        return json({ error: `You need ${AI_WAIVER_COST} credits to generate another AI waiver. You have ${started.new_balance ?? 0}.`, code: "insufficient_credits", credits: started.new_balance ?? 0 }, 402);
      case "duplicate":
        // Same request sent twice (retry or double-click): never a second charge.
        if (started.status === "completed" && started.result) {
          return json({ draft: started.result, free: started.is_free === true, charged: started.credits_charged ?? 0, new_balance: started.new_balance ?? null, repeated: true });
        }
        if (started.status === "started") return json({ error: "Your waiver is still being written. Give it a moment.", code: "in_progress" }, 409);
        return json({ error: "That attempt didn't finish and you were not charged. Please try again.", code: "retry" }, 409);
    }

    let draft: WaiverDraft;
    try {
      draft = assembleDraft(await deps.draft(input), input);
    } catch (err) {
      console.error("ai-waiver-builder draft failed", err instanceof Error ? err.message : err);
      // Release the free slot or return the credits. If this call fails too, the next request releases it.
      await deps.finish(body.request_id, false, null).catch((e) => console.error("ai-waiver-builder refund failed", e));
      return json({ error: "We couldn't write that waiver. You were not charged — please try again.", code: "generation_failed" }, 502);
    }

    await deps.finish(body.request_id, true, draft).catch((e) => console.error("ai-waiver-builder finish failed", e));
    return json({ draft, free: started.is_free === true, charged: started.credits_charged ?? 0, new_balance: started.new_balance ?? null });
  };
}
