import { createClient } from 'npm:@supabase/supabase-js@2.57.2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3.25.76';
import { CRM_STAGES, normalizeDomain } from './crm-policy.ts';
export { z };
export const adminDb = () => createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
export type CrmDb = ReturnType<typeof adminDb>;
export class CrmError extends Error { constructor(public status: number, message: string, public retryAfter?: number) { super(message); } }
export function json(data: unknown, status=200, extra: Record<string,string>={}) { return new Response(JSON.stringify(data), { status, headers:{...corsHeaders, 'Content-Type':'application/json', 'Cache-Control':'no-store', ...extra} }); }
export function failure(e: unknown) {
  if(e instanceof z.ZodError) return json({error:'Invalid request', fields:e.flatten().fieldErrors},400);
  if(e instanceof CrmError) return json({error:e.message},e.status,e.retryAfter?{'Retry-After':String(e.retryAfter)}:{});
  console.error('CRM operation failed', e instanceof Error ? e.name : 'unknown');
  return json({error:'Unable to complete this CRM request. Please try again.'},500);
}
export async function readBody(req: Request) {
  const body = await req.text();
  if(new TextEncoder().encode(body).length>256000) throw new CrmError(413,'Request is too large');
  try { return JSON.parse(body); } catch { throw new CrmError(400,'Invalid JSON'); }
}
export async function hash(value: string) { return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join(''); }
export async function requireAdmin(req: Request, db: CrmDb) {
  const bearer = req.headers.get('authorization')?.replace(/^Bearer /i,'');
  if(!bearer) throw new CrmError(401,'Please sign in');
  const {data,error}=await db.auth.getUser(bearer);
  if(error || !data.user || data.user.is_anonymous) throw new CrmError(401,'Please sign in');
  const allowed=await db.from('crm_administrators').select('user_id').eq('user_id',data.user.id).maybeSingle();
  if(allowed.error || !allowed.data) throw new CrmError(403,'CRM administrator access required');
  return data.user;
}
export async function settings(db: CrmDb) { const r=await db.from('crm_settings').select('*').eq('id',1).single(); if(r.error || !r.data) throw new CrmError(503,'CRM is temporarily unavailable'); return r.data; }
export async function limit(db: CrmDb, scope: string, key: string, max: number, seconds: number) {
  const r=await db.rpc('crm_take_limit',{p_scope:scope,p_key:await hash(key),p_limit:max,p_seconds:seconds});
  if(r.error || !r.data) throw new CrmError(503,'Traffic protection is temporarily unavailable');
  if(!r.data.allowed) throw new CrmError(429,'Too many requests. Please try again later.',Number(r.data.retry_after));
}
const text=z.string().trim().max(255);
export const Prospect=z.object({ business_name:text.min(1), website:z.string().url().max(2048), contact_name:text.optional(), email:z.string().email().max(255).optional(),phone:text.optional(),business_category:text.optional(),location:text.optional(),estimated_volume:z.number().int().min(0).max(10000000).optional(),qualification_score:z.number().int().min(0).max(100).optional(),source:text.optional(),research_evidence:z.array(z.object({url:z.string().url().max(2048),fact:z.string().trim().min(1).max(1000),verified:z.boolean()})).min(1).max(20) }).strict();
export const RecordPatch=z.object({business_name:text.optional(),contact_name:text.nullable().optional(),email:z.string().email().max(255).nullable().optional(),phone:text.nullable().optional(),website:z.string().url().max(2048).nullable().optional(),business_category:text.nullable().optional(),location:text.nullable().optional(),estimated_volume:z.number().int().nonnegative().nullable().optional(),stage:z.enum(CRM_STAGES).optional(),tags:z.array(text.min(1)).max(30).optional()}).strict();
export async function upsertProspect(db: CrmDb, input: unknown) {
  const p=Prospect.parse(input); const r=await db.rpc('crm_upsert_prospect',{p_data:{...p,normalized_domain:normalizeDomain(p.website),email:p.email?.toLowerCase()}});
  if(r.error) throw new CrmError(409,'Identity conflict or existing customer. Administrator review required.');
  return r.data as string;
}
export async function audit(db: CrmDb, kind: string, actor: string, recordId?: string, content='', metadata: Record<string,unknown>={}) {
  const r=await db.from('crm_activities').insert({kind,actor_id:actor,record_id:recordId,content,metadata});
  if(r.error) throw new CrmError(500,'Unable to save audit history');
}
export async function claimRequest(db: CrmDb, actor: string, key: string, body: unknown) {
  const bodyHash=await hash(JSON.stringify(body));
  const r=await db.from('crm_requests').insert({actor,request_key:key,body_hash:bodyHash});
  if(!r.error) return null;
  if(r.error.code!=='23505') throw new CrmError(503,'Unable to reserve request');
  const old=await db.from('crm_requests').select('body_hash,status,response').eq('actor',actor).eq('request_key',key).single();
  if(old.error || old.data.body_hash!==bodyHash) throw new CrmError(409,'Idempotency key conflicts with a different request');
  if(old.data.status==='processing') throw new CrmError(409,'Request is still processing',2);
  if(old.data.response?.failed) throw new CrmError(400,old.data.response.error??'Previous request failed');
  return old.data.response;
}
export async function finishRequest(db: CrmDb, actor: string,key: string,response: unknown) { const r=await db.from('crm_requests').update({status:'completed',response}).eq('actor',actor).eq('request_key',key); if(r.error) throw new CrmError(503,'Unable to finalize request'); }