// Sends one claimed notification and reports what happened. No database access here, so it can be tested alone.
export type Claimed = {
  delivery_id: string; attempt: number; url: string; secret: string; endpoint_active: boolean;
  event_id: string; event_type: string; payload: Record<string, unknown>;
};
export type Outcome = { status: number; body: string; permanent: boolean };

async function sign(secret: string, body: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(body));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function deliver(
  row: Claimed,
  deps: { fetch: typeof fetch; isSafe: (url: string) => Promise<boolean>; timeoutMs?: number },
): Promise<Outcome> {
  if (!row.endpoint_active) return { status: 0, body: "Endpoint is switched off", permanent: true };
  if (!(await deps.isSafe(row.url))) {
    return { status: 0, body: "Blocked: the address must be a public https URL", permanent: true };
  }
  const body = JSON.stringify(row.payload);
  try {
    const res = await deps.fetch(row.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "RentalWaivers-Webhooks/1",
        "X-Webhook-Event": row.event_type,
        // Same value on every retry of this event, so a receiver can ignore repeats.
        "X-Webhook-Id": row.event_id,
        "Idempotency-Key": row.event_id,
        "X-Webhook-Attempt": String(row.attempt),
        "X-Webhook-Signature": `sha256=${await sign(row.secret, body)}`,
      },
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(deps.timeoutMs ?? 10_000),
    });
    const text = await res.text().catch(() => "");
    return { status: res.status, body: text.slice(0, 2000), permanent: false };
  } catch (e) {
    return { status: 0, body: e instanceof Error ? e.message : "Network error", permanent: false };
  }
}
