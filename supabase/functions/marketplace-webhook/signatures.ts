// Webhook authentication helpers. Each one follows the provider's published scheme.
const enc = new TextEncoder();

export function timingSafeEqual(a: string, b: string): boolean {
  const x = enc.encode(a), y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

async function hmacSha256(key: Uint8Array, message: string): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey("raw", key as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(message)));
}
const toBase64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const toHex = (b: Uint8Array) => Array.from(b).map((v) => v.toString(16).padStart(2, "0")).join("");
function fromBase64(s: string): Uint8Array | null {
  try { return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); } catch { return null; }
}

/** Guesty signs with Svix: HMAC-SHA256 over "id.timestamp.rawBody", key = base64 part of whsec_…, base64 output. */
export async function verifySvix(p: {
  secret: string; id: string | null; timestamp: string | null; signature: string | null; body: string;
  nowSeconds?: number; toleranceSeconds?: number;
}): Promise<boolean> {
  if (!p.secret || !p.id || !p.timestamp || !p.signature) return false;
  const ts = Number(p.timestamp);
  const now = p.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (!Number.isFinite(ts) || Math.abs(now - ts) > (p.toleranceSeconds ?? 300)) return false;
  const key = fromBase64(p.secret.replace(/^whsec_/, ""));
  if (!key || key.length === 0) return false;
  const expected = toBase64(await hmacSha256(key, `${p.id}.${p.timestamp}.${p.body}`));
  // The header may carry several space-separated "v1,<signature>" values during key rotation.
  return p.signature.split(" ").some((part) => {
    const [version, value] = part.split(",");
    return version === "v1" && !!value && timingSafeEqual(value, expected);
  });
}

/** Uplisting: X-Uplisting-Signature is hex HMAC-SHA256 over "<X-Uplisting-Timestamp>.<rawBody>". */
export async function verifyUplisting(p: {
  secret: string; timestamp: string | null; signature: string | null; body: string;
}): Promise<boolean> {
  if (!p.secret || !p.timestamp || !p.signature) return false;
  const expected = toHex(await hmacSha256(enc.encode(p.secret), `${p.timestamp}.${p.body}`));
  return timingSafeEqual(p.signature.trim().toLowerCase(), expected);
}
