import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { WEBHOOK_EVENTS, WEBHOOK_RETRY_SCHEDULE, isZapierUrl, sampleWebhookPayload } from "@/lib/webhook-events";

const api = readFileSync("supabase/functions/waiverflow-api/index.ts", "utf8");
// The change was applied in parts; the rules may live in any of them.
const migration = [1, 2, 3].map((n) => readFileSync(`docs/zapier/migration-part${n}.sql`, "utf8")).join("\n");

describe("webhook events offered on the Webhooks screen", () => {
  it("are exactly the events the API accepts for subscriptions", () => {
    const accepted = api.match(/const HOOK_EVENTS = \[([^\]]+)\]/)![1].match(/envelope\.\w+/g);
    expect(WEBHOOK_EVENTS.map((e) => e.type)).toEqual(accepted);
  });

  it("are exactly the statuses the database captures, and never drafts", () => {
    const captured = migration.match(/NOT IN \(([^)]+)\) THEN RETURN NULL; END IF;\s+-- drafts never fire/)![1].match(/\w+/g)!;
    expect(WEBHOOK_EVENTS.map((e) => e.type)).toEqual(captured.map((s) => `envelope.${s}`));
    expect(captured).not.toContain("draft");
    expect(WEBHOOK_EVENTS.map((e) => e.type)).not.toContain("envelope.signed");
  });

  it("describes the same retry waits the database enforces", () => {
    const waits = migration.match(/ARRAY\[([^\]]+)\]\)\[d\.attempt\]/)![1].match(/'([^']+)'/g)!.map((s) => s.replace(/'/g, ""));
    expect(WEBHOOK_RETRY_SCHEDULE).toEqual(waits);
  });

  it("labels only real Zapier addresses as Zapier", () => {
    expect(isZapierUrl("https://hooks.zapier.com/hooks/standard/1/abc")).toBe(true);
    expect(isZapierUrl("https://zapier.com.evil.example/x")).toBe(false);
    expect(isZapierUrl("not a url")).toBe(false);
  });

  it("sample notification has the same fields as a real one", () => {
    const real = migration.match(/jsonb_build_object\(\s+'event'[\s\S]+?INTO v_payload/)![0].match(/'(\w+)',/g)!.map((s) => s.slice(1, -2));
    expect(Object.keys(sampleWebhookPayload()).sort()).toEqual([...new Set(real)].sort());
  });
});
