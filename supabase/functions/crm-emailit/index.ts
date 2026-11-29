import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { adminDb, requireAdmin, json, failure, readBody, z, CrmError, audit } from '../_shared/crm-server.ts';
import { canSyncMarketing } from '../_shared/crm-policy.ts';
import { emailitProvider as provider } from '../_shared/crm-email-provider.ts';
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:corsHeaders});
 try{
  if(req.method!=='POST')throw new CrmError(405,'Use POST');
  const db=adminDb();const user=await requireAdmin(req,db);const b=z.object({action:z.enum(['status','audiences','campaigns','templates','automations','sync','resource_register']),record_id:z.string().uuid().optional(),audience_id:z.string().regex(/^aud_[a-zA-Z0-9]+$/).optional(),approved:z.boolean().default(false),page:z.number().int().min(1).max(10000).default(1),resource_id:z.string().regex(/^[a-z]+_[a-zA-Z0-9]+$/).optional(),resource_kind:z.enum(['audience','campaign','template','automation']).optional()}).strict().parse(await readBody(req));
  if(b.action==='status'){
    const r=await db.from('crm_email_resources').select('*').eq('kind','domain').eq('name','rentalwaivers.com').single();if(r.error)throw r.error;
    const domain=await provider(`/domains/${encodeURIComponent(r.data.provider_id)}`);
    if(domain.name!=='rentalwaivers.com')throw new CrmError(403,'Domain ownership mismatch');
    const verified=domain.verification_status==='verified'&&domain.spf_status==='ok'&&domain.dkim_status==='ok'&&domain.return_path_status==='ok';
    const saved=await db.from('crm_email_resources').update({verified_at:verified?new Date().toISOString():null}).eq('kind','domain').eq('provider_id',r.data.provider_id);if(saved.error)throw saved.error;
    const dns=await db.from('crm_email_settings').update({dns_verified_at:verified&&domain.inbound_status==='ok'&&(!domain.inbound_key||domain.inbound_key==='inbound')?new Date().toISOString():null}).eq('id',1);if(dns.error)throw dns.error;
    const expected=(Deno.env.get('SUPABASE_URL')??'')+'/functions/v1/crm-emailit-webhook';
    const hooks=await provider('/webhooks?limit=100');
    const hook=(Array.isArray(hooks.data)?hooks.data:[]).find((v:{url?:string;enabled?:boolean;all_events?:boolean;events?:string[]})=>v.url===expected&&v.enabled&&(v.all_events||['email.received','email.delivered','email.bounced','email.complained'].every(t=>v.events?.includes(t))));
    let configured=false;
    if(hook&&typeof hook.id==='string'){
      // The provider-issued secret stays server-only; no provider webhook object is returned to the browser or Muse.
      const detail=await provider(`/webhooks/${encodeURIComponent(hook.id)}`);
      configured=typeof detail.secret==='string'&&Boolean(Deno.env.get('EMAILIT_CRM_WEBHOOK_SECRET'))&&detail.secret===Deno.env.get('EMAILIT_CRM_WEBHOOK_SECRET');
    }
    const webhook=await db.from('crm_email_settings').update({webhook_configured_at:configured?new Date().toISOString():null}).eq('id',1);if(webhook.error)throw webhook.error;
    const contacts=await db.from('crm_records').select('id',{count:'exact',head:true}).not('emailit_contact_id','is',null);
    await audit(db,'emailit.domain_checked',user.id,undefined,'',{verified,inbound_status:domain.inbound_status});
    return json({connected:true,contacts:contacts.count??0,verified_sender:verified,inbound_dns_verified:domain.inbound_status==='ok',webhook_configured:configured,marketing_sends_enabled:false});
  }
  if(['audiences','campaigns','templates','automations'].includes(b.action)){
    const kind=b.action.slice(0,-1);const r=await db.from('crm_email_resources').select('provider_id,name,verified_at,isolation_approved_at').eq('kind',kind).range((b.page-1)*25,b.page*25-1);if(r.error)throw r.error;
    return json({data:r.data??[],scope:'RentalWaivers registered resources only'});
  }
  if(b.action==='resource_register'){
    if(!b.resource_id||!b.resource_kind)throw new CrmError(400,'Resource type and ID required');
    const paths={audience:'audiences',campaign:'campaigns',template:'templates',automation:'automations'};
    const resource=await provider(`/${paths[b.resource_kind]}/${encodeURIComponent(b.resource_id)}`);
    if(resource.id!==b.resource_id||typeof resource.name!=='string'||!resource.name.startsWith('RentalWaivers:'))throw new CrmError(403,'Only explicitly named RentalWaivers resources may be registered');
    // A label is not proof of isolation. Separate administrative review must approve memberships and trigger dependencies.
    const saved=await db.from('crm_email_resources').upsert({kind:b.resource_kind,provider_id:b.resource_id,name:resource.name,verified_at:new Date().toISOString(),isolation_approved_at:null,approved_by:null});if(saved.error)throw saved.error;
    await audit(db,'emailit.resource_registered',user.id,undefined,'',{kind:b.resource_kind,resource_id:b.resource_id});return json({registered:true,isolation_review_required:true});
  }
  if(!b.record_id||!b.audience_id)throw new CrmError(400,'Choose a contact and an audience');
  const controls=await db.from('crm_email_settings').select('suspended').eq('id',1).single();if(controls.error)throw controls.error;if(controls.data.suspended)throw new CrmError(503,'Email operations are suspended');
  const resource=await db.from('crm_email_resources').select('provider_id').eq('kind','audience').eq('provider_id',b.audience_id).not('isolation_approved_at','is',null).maybeSingle();if(resource.error)throw resource.error;if(!resource.data)throw new CrmError(403,'Audience isolation must be approved before contact sync');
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
    // An existing workspace-wide contact may belong to PRNM. Do not read its contents, rewrite it or re-subscribe it.
    throw new CrmError(409,'This address already exists in the shared Emailit workspace; review contact ownership in Emailit before linking it');
  }
  if(typeof data.id!=='string')throw new CrmError(502,'Emailit did not return a contact ID');
  const saved=await db.from('crm_records').update({emailit_contact_id:data.id}).eq('id',b.record_id);if(saved.error)throw saved.error;await audit(db,'emailit.contact_synced',user.id,b.record_id,'',{audience_id:b.audience_id});return json({synced:true,id:data.id});
 }catch(e){return failure(e);}
});