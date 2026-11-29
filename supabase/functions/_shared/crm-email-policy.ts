export const INBOUND_DOMAIN = 'inbound.rentalwaivers.com';
export const SENDER_DOMAINS = ['rentalwaivers.com'] as const;
export const OUTBOUND_EVENTS = ['email.accepted','email.delivered','email.attempted','email.bounced','email.failed','email.rejected','email.suppressed','email.complained','email.loaded','email.clicked','email.canceled','email.held'] as const;
export type EmailEvent = {event_id:string;type:string;object?:Record<string,unknown>;data?:{object:Record<string,unknown>}};
export function eventObject(e:EmailEvent):Record<string,unknown> {return e.data?.object??e.object??{};}
export function address(value:unknown):string|null {
  if(typeof value!=='string'||value.length>500)return null;
  const m=value.trim().match(/^(?:[^<>\r\n]*<)?([a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9.-]+)>?$/);
  return m?.[1]?.toLowerCase()??null;
}
export function outboundIdentity(e:EmailEvent) {
  const o=eventObject(e);const nested=o.email&&typeof o.email==='object'?o.email as Record<string,unknown>:null;
  return {id:typeof o.email_id==='string'?o.email_id:typeof nested?.id==='string'?nested.id:typeof o.id==='string'?o.id:null,
    sender:address(nested?.mail_from??nested?.from??o.from??o.mail_from),recipient:address(nested?.rcpt_to??nested?.to??o.to??o.rcpt_to)};
}
export function rentalWaiversSender(value:unknown):boolean {const a=address(value);return Boolean(a&&SENDER_DOMAINS.some(d=>a.split('@')[1]===d));}
export function inboundRecipient(e:EmailEvent):string|null {
  if(e.type!=='email.received')return null;
  const a=address(eventObject(e).to);
  return a&&/^reply-[a-f0-9]{48}@inbound\.rentalwaivers\.com$/.test(a)?a:null;
}
export function emailBudgetAllows(dailyUsed:number,monthlyUsed:number,dailyBudget:number,monthlyBudget:number,count:number):boolean {
  return Number.isInteger(count)&&count>0&&dailyUsed+count<=dailyBudget&&monthlyUsed+count<=monthlyBudget;
}
export async function verifyRawEmailitSignature(raw:Uint8Array,signature:string|null,timestamp:string|null,secret:string,now=Date.now()/1000):Promise<boolean>{
  if(!signature||!timestamp||!/^\d+$/.test(timestamp)||Math.abs(now-Number(timestamp))>300||!/^[a-f0-9]{64}$/.test(signature))return false;
  const prefix=new TextEncoder().encode(`${timestamp}.`);const bytes=new Uint8Array(prefix.length+raw.length);bytes.set(prefix);bytes.set(raw,prefix.length);
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const mac=new Uint8Array(await crypto.subtle.sign('HMAC',key,bytes));let diff=0;
  for(let i=0;i<mac.length;i++)diff|=mac[i]^parseInt(signature.slice(i*2,i*2+2),16);
  return diff===0;
}
/** Relevant database failures must produce a retryable response, never successful acknowledgement. */
export async function persistRelevantEvent(write:()=>Promise<{error:unknown;data:unknown}>):Promise<unknown>{
  const result=await write();if(result.error)throw new Error('Relevant email event was not durably recorded');return result.data;
}