// What a webhook or Zapier subscription can listen for. Must match HOOK_EVENTS in
// supabase/functions/waiverflow-api and the statuses captured by the database (docs/zapier/migration.sql).
export const WEBHOOK_EVENTS = [
  { type: "envelope.sent", label: "Waiver sent" },
  { type: "envelope.viewed", label: "Waiver opened" },
  { type: "envelope.completed", label: "Waiver completed" },
  { type: "envelope.expired", label: "Waiver expired" },
  { type: "envelope.canceled", label: "Waiver canceled" },
] as const;

// Waits between delivery attempts (six attempts in total), as enforced by webhook_finish_delivery.
export const WEBHOOK_RETRY_SCHEDULE = ["1 minute", "5 minutes", "30 minutes", "2 hours", "6 hours"];

export const webhookEventLabel = (type: string) =>
  WEBHOOK_EVENTS.find((e) => e.type === type)?.label ?? type;

export function isZapierUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === "zapier.com" || host.endsWith(".zapier.com");
  } catch {
    return false;
  }
}

// Same fields, in the same shape, as a real "Waiver completed" notification.
export function sampleWebhookPayload(now = new Date()) {
  const id = crypto.randomUUID();
  return {
    event: "envelope.completed",
    event_id: crypto.randomUUID(),
    occurred_at: now.toISOString(),
    id,
    waiver_id: id,
    status: "completed",
    signer_name: "Jane Smith",
    signer_email: "jane@example.com",
    booking_id: "bk_test_001",
    listing_id: null,
    template_id: crypto.randomUUID(),
    template_name: "Sample Waiver",
    is_group_waiver: false,
    created_at: now.toISOString(),
    signed_at: now.toISOString(),
  };
}
