import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { adminDb, requireAdmin, json, failure, readBody, z, CrmError, audit } from '../_shared/crm-server.ts';
import { canSyncMarketing } from '../_shared/crm-policy.ts';
async function provider(path:string,method='GET',body?:unknown){
 const key=Deno.env.get('UDC_EMAILIT_API_KEY'), gateway=Deno.env.get('LOVABLE_API_KEY');if(!key||!gateway)throw new CrmError(503,'Emailit connection is not configured');
 const r=await fetch(`https://connector-gateway.lovable.dev/udc_emailit${path}`,{method,headers:{Authorization:`Bearer ${gateway}`,'X-Connection-Api-Key':key,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
 const raw=await r.text();if(!r.ok)throw new CrmError(r.status,`Emailit ${r.status}: ${raw.slice(0,600)}`);return JSON.parse(raw);
}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:corsHeaders});
 try{
  const db=adminDb();const user=await requireAdmin(req,db);const b=z.object({action:z.enum(['status','audiences','campaigns','templates','automations','sync']),record_id:z.string().uuid().optional(),audience_id:z.string().regex(/^aud_[a-zA-Z0-9]+$/).optional(),approved:z.boolean().default(false),page:z.number().int().min(1).max(10000).default(1)}).strict().parse(await readBody(req));
  if(b.action==='status'){const data=await provider('/contacts?limit=1');return json({connected:true,contacts:data.total_records??null,marketing_sends_enabled:false});}
  if(['audiences','campaigns','templates','automations'].includes(b.action))return json(await provider(`/${b.action}?${['templates','automations'].includes(b.action)?'per_page':'limit'}=25&page=${b.page}`));
  if(!b.record_id||!b.audience_id)throw new CrmError(400,'Choose a contact and an audience');
  const r=await db.from('crm_records').select('*').eq('id',b.record_id).single();if(r.error||!r.data)throw new CrmError(404,'Contact not found');
  const suppressed=await db.from('suppressed_emails').select('id').eq('email',r.data.email??'').limit(1);if(suppressed.error)throw suppressed.error;
  if(!canSyncMarketing(r.data,b.approved,Boolean(suppressed.data?.length)))throw new CrmError(403,'Documented opt-in, approval and an unsuppressed address are required');
  const names=(r.data.contact_name??'').split(' ');
  // No automated sending endpoint exists. This only adds a reviewed opt-in contact to an audience.
  const body={email:r.data.email,first_name:names[0]??'',last_name:names.slice(1).join(' '),audiences:[b.audience_id],custom_fields:{company:r.data.business_name,business_category:r.data.business_category??'',source:r.data.source},tags:r.data.tags};
  let data;
  try { data=await provider('/contacts','POST',body); }
  catch(e){
    if(!(e instanceof CrmError)||e.status!==409)throw e;
    // Do not re-subscribe an address the provider already marks unsubscribed.
    const existing=await provider(`/contacts/${encodeURIComponent(r.data.email??'')}`);
    if(existing.unsubscribed)throw new CrmError(403,'Emailit has this address unsubscribed; review consent before resubscribing');
    data=await provider(`/contacts/${encodeURIComponent(r.data.email??'')}`,'POST',{first_name:body.first_name,last_name:body.last_name});
  }
  if(typeof data.id!=='string')throw new CrmError(502,'Emailit did not return a contact ID');
  const saved=await db.from('crm_records').update({emailit_contact_id:data.id}).eq('id',b.record_id);if(saved.error)throw saved.error;await audit(db,'emailit.contact_synced',user.id,b.record_id,'',{audience_id:b.audience_id});return json({synced:true,id:data.id});
 }catch(e){return failure(e);}
});