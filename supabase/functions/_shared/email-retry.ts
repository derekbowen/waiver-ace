export const MAX_EMAIL_ATTEMPTS=5;
export function retryDelaySeconds(attempt:number,retryAfter=0){return Math.min(900,Math.max(retryAfter,30*2**Math.max(0,attempt-1)));}
export async function deliveryIdentity(key:string,recipient:string){const bytes=new TextEncoder().encode(key+':'+recipient.trim().toLowerCase());return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');}
