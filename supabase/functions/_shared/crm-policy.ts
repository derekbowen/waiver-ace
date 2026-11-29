export const CRM_STAGES = ['discovered_prospect', 'research_required', 'qualified_prospect', 'outreach_approved', 'contacted', 'interested', 'registered', 'paying_customer', 'repeat_customer', 'inactive_customer', 'lost_prospect'] as const;
export const MUSE_SCOPES = ['prospects:read', 'prospects:write', 'activities:write', 'tasks:read', 'tasks:write', 'metrics:read'] as const;
export const MANUAL_STAGES = CRM_STAGES.filter(s => !['registered','paying_customer','repeat_customer'].includes(s));
export const TRAFFIC_DEFAULTS = { visitorPerMinute: 10, ipPerHour: 50, musePerMinute: 120, bulkMax: 100 };
export function normalizeDomain(website: string): string {
  const u = new URL(website);
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) throw new Error('Use a public business website');
  return u.hostname.toLowerCase().replace(/^www\./, '');
}
export function canSyncMarketing(record: {email?: string | null; marketing_consent: string; consent_at?: string | null; consent_source?: string | null}, approved: boolean, suppressed: boolean): boolean {
  return Boolean(approved && record.email && record.marketing_consent === 'opted_in' && record.consent_at && record.consent_source && !suppressed);
}
export function verifiedStage(purchases: number): 'registered' | 'paying_customer' | 'repeat_customer' {
  return purchases >= 2 ? 'repeat_customer' : purchases === 1 ? 'paying_customer' : 'registered';
}
/** Gateway credits, not waiver credits or verified cash dollars. Conservative UTF-8 byte upper bound. */
export function reserveAiCredits(input: string, maxOutput = 512): number {
  return new TextEncoder().encode(input).length * 0.00004 + maxOutput * 0.0002;
}
export function csvCell(value: unknown): string {
  let s = String(value ?? '');
  if (/^[\s]*[=+@-]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}
export async function verifyEmailitSignature(body: string, signature: string | null, timestamp: string | null, secret: string, nowSeconds = Date.now()/1000): Promise<boolean> {
  if (!signature || !timestamp || !/^\d+$/.test(timestamp) || Math.abs(nowSeconds-Number(timestamp)) > 300 || !/^[a-f0-9]{64}$/.test(signature)) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name:'HMAC', hash:'SHA-256' }, false, ['sign']);
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${timestamp}.${body}`)));
  const expected = Array.from(bytes, b=>b.toString(16).padStart(2,'0')).join('');
  let diff = 0;
  for(let i=0;i<64;i++) diff |= expected.charCodeAt(i)^signature.charCodeAt(i);
  return diff === 0;
}