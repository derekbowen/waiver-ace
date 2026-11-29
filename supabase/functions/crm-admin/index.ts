import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { adminDb, requireAdmin, readBody, json, failure, z, CrmError, settings, audit, hash, RecordPatch, upsertProspect } from '../_shared/crm-server.ts';
import { MANUAL_STAGES, MUSE_SCOPES, normalizeDomain, verifiedStage } from '../_shared/crm-policy.ts';
const uuid=z.string().uuid();
const Request=z.object({action:z.string().max(40),id:uuid.optional(),page:z.number().int().min(0).max(100000).default(0),search:z.string().max(100).default(''),stage:z.string().max(40).default(''),category:z.string().max(100).default(''),from:z.string().datetime().optional(),to:z.string().datetime().optional(),data:z.unknown().optional()});
Deno.serve(async req=>{
  if(req.method==='OPTIONS') return new Response('ok',{headers:corsHeaders});
  try {
    if(req.method!=='POST') throw new CrmError(405,'Use POST');
    const db=adminDb(); const user=await requireAdmin(req,db); const b=Request.parse(await readBody(req));
    const id=b.id; const requireId=()=>{if(!id) throw new CrmError(400,'Record is required');return id;};
    if(b.action==='bootstrap') {
      const [s,admins,notifications]=await Promise.all([settings(db),db.from('crm_administrators').select('user_id'),db.from('crm_notifications').select('*').eq('resolved',false).order('created_at',{ascending:false}).limit(50)]);
      return json({settings:s,admins:admins.data??[],notifications:notifications.data??[]});
    }
    if(b.action==='overview') {
      const r=await db.rpc('crm_overview',{p_from:b.from??new Date(Date.now()-30*86400000).toISOString(),p_to:b.to??new Date().toISOString()});
      if(r.error) throw r.error; return json(r.data);
    }
    if(b.action==='email_health') {const r=await db.rpc('crm_email_health');if(r.error)throw r.error;return json(r.data);}
    if(b.action==='email_inbox') {const r=await db.from('crm_email_messages').select('id,record_id,conversation_id,sender,recipient,subject,body_text,status,read_at,created_at',{count:'exact'}).eq('direction','inbound').order('created_at',{ascending:false}).range(b.page*25,b.page*25+24);if(r.error)throw r.error;return json({messages:r.data??[],count:r.count??0});}
    if(b.action==='email_read') {const r=await db.from('crm_email_messages').update({read_at:new Date().toISOString()}).eq('id',requireId()).eq('direction','inbound');if(r.error)throw r.error;await audit(db,'email.reply_read',user.id,undefined,'',{message_id:id});return json({ok:true});}
    if(b.action==='email_route') {const r=await db.rpc('crm_issue_reply_route',{p_conversation_id:requireId()});if(r.error)throw new CrmError(400,'An active conversation linked to a CRM contact is required');await audit(db,'email.reply_address_issued',user.id,undefined,'',{conversation_id:id});return json({reply_address:r.data,inbound_enabled:false});}
    if(b.action==='email_controls') {
      const p=z.object({suspended:z.boolean().optional(),inbound_enabled:z.boolean().optional(),daily_budget:z.number().int().min(0).max(1000000).optional(),monthly_budget:z.number().int().min(0).max(10000000).optional()}).strict().parse(b.data);
      if(p.suspended===false||p.inbound_enabled===true){
        const s=await db.from('crm_email_settings').select('*').eq('id',1).single();if(s.error)throw s.error;
        const d=await db.from('crm_email_resources').select('verified_at').eq('kind','domain').eq('name','rentalwaivers.com').single();if(d.error)throw d.error;
        if(!Deno.env.get('EMAILIT_CRM_WEBHOOK_SECRET')||!d.data.verified_at||!s.data.webhook_verified_at||!s.data.webhook_configured_at)throw new CrmError(409,'Verified sender and a successful signed webhook test are required before enabling email');
        if(p.inbound_enabled===true&&!s.data.dns_verified_at)throw new CrmError(409,'Incoming DNS is not verified');
      }
      const r=await db.from('crm_email_settings').update({...p,updated_at:new Date().toISOString()}).eq('id',1);if(r.error)throw r.error;await audit(db,'email.controls_updated',user.id,undefined,'',p);return json({ok:true});
    }
    if(b.action==='email_resource_review') {
      const p=z.object({kind:z.enum(['audience','campaign','template','automation']),provider_id:z.string().regex(/^[a-z]+_[a-zA-Z0-9]+$/),evidence:z.string().trim().min(20).max(2000)}).strict().parse(b.data);
      const r=await db.from('crm_email_resources').update({isolation_approved_at:new Date().toISOString(),approved_by:user.id}).eq('kind',p.kind).eq('provider_id',p.provider_id).not('verified_at','is',null).select('provider_id');if(r.error)throw r.error;if(!r.data?.length)throw new CrmError(404,'Register and verify the RentalWaivers resource first');await audit(db,'email.resource_isolation_approved',user.id,undefined,p.evidence,{kind:p.kind,provider_id:p.provider_id});return json({ok:true});
    }
    if(b.action==='campaign_approve') {
      const p=z.object({approved:z.literal(true)}).strict().parse(b.data);
      const r=await db.rpc('crm_approve_campaign',{p_campaign_id:requireId(),p_admin_id:user.id});if(r.error)throw r.error;return json({approved:p.approved,sending_enabled:false});
    }
    if(b.action==='records') {
      let q=db.from('crm_records').select('*',{count:'exact'}).order('last_activity_at',{ascending:false}).range(b.page*25,b.page*25+24);
      if(b.search) q=q.ilike('business_name',`%${b.search.replace(/[%_]/g,'')}%`);
      if(b.stage) q=q.eq('stage',b.stage); if(b.category) q=q.eq('business_category',b.category);
      const r=await q; if(r.error) throw r.error;
      const orgs=(r.data??[]).map(v=>v.org_id).filter(Boolean);
      const w=orgs.length?await db.from('wallets').select('org_id,credits').in('org_id',orgs):{data:[]};
      return json({records:r.data??[],count:r.count??0,wallets:w.data??[]});
    }
    if(b.action==='create') { const record=await upsertProspect(db,b.data);await audit(db,'record.created',user.id,record);return json({id:record}); }
    if(b.action==='update') {
      const p=RecordPatch.parse(b.data); if(p.stage&&!MANUAL_STAGES.includes(p.stage)) throw new CrmError(400,'Customer stages require verified platform events');
      const r=await db.from('crm_records').update({...p,...(p.website?{normalized_domain:normalizeDomain(p.website)}:{}),updated_at:new Date().toISOString()}).eq('id',requireId());
      if(r.error) throw new CrmError(409,'Duplicate identity or invalid update');await audit(db,'record.updated',user.id,id);return json({ok:true});
    }
    if(b.action==='consent') {
      const p=z.object({status:z.enum(['opted_in','opted_out']),evidence:z.string().trim().min(10).max(1000)}).parse(b.data);
      const r=await db.from('crm_records').update({marketing_consent:p.status,consent_source:p.evidence,consent_at:new Date().toISOString()}).eq('id',requireId());
      if(r.error) throw r.error; await audit(db,'consent.recorded',user.id,id,p.evidence,{status:p.status});return json({ok:true});
    }
    if(b.action==='detail') {
      const record=await db.from('crm_records').select('*').eq('id',requireId()).single();if(record.error) throw new CrmError(404,'Record not found');
      const [activities,tasks,payments,wallet,consumed]=await Promise.all([db.from('crm_activities').select('*').eq('record_id',id).order('created_at',{ascending:false}).range(b.page*25,b.page*25+24),db.from('crm_tasks').select('*').eq('record_id',id).limit(50),db.from('crm_payment_events').select('*').eq('record_id',id).order('paid_at',{ascending:false}).limit(50),record.data.org_id?db.from('wallets').select('credits').eq('org_id',record.data.org_id).maybeSingle():Promise.resolve({data:null}),record.data.org_id?db.rpc('crm_consumed_credits',{p_org:record.data.org_id}):Promise.resolve({data:0})]);
      return json({record:record.data,activities:activities.data??[],tasks:tasks.data??[],payments:payments.data??[],balance:wallet.data?.credits??null,consumed:consumed.data??0});
    }
    if(b.action==='note') {
      const p=z.object({content:z.string().trim().min(1).max(4000),kind:z.enum(['note','outreach_draft','email_correspondence']).default('note')}).parse(b.data);await audit(db,p.kind,user.id,requireId(),p.content);return json({ok:true});
    }
    if(b.action==='tasks') { const r=await db.from('crm_tasks').select('*',{count:'exact'}).order('due_at').range(b.page*25,b.page*25+24);if(r.error) throw r.error;return json({tasks:r.data??[],count:r.count}); }
    if(b.action==='task_create') {
      const p=z.object({title:z.string().trim().min(1).max(255),record_id:uuid.optional(),due_at:z.string().datetime().optional(),assigned_to:uuid.optional(),assigned_key_id:uuid.optional()}).parse(b.data);
      const r=await db.from('crm_tasks').insert(p).select().single();if(r.error) throw r.error;await audit(db,'task.created',user.id,p.record_id,p.title);return json(r.data);
    }
    if(b.action==='task_update') {const p=z.object({status:z.enum(['open','in_progress','completed','canceled'])}).parse(b.data);const r=await db.from('crm_tasks').update(p).eq('id',requireId());if(r.error) throw r.error;await audit(db,'task.updated',user.id,undefined,'',{task_id:id,status:p.status});return json({ok:true});}
    if(b.action==='conversations') { const r=await db.from('crm_conversations').select('id,record_id,account_user_id,status,control,assigned_to,origin_path,first_touch,last_touch,last_activity_at,created_at',{count:'exact'}).order('last_activity_at',{ascending:false}).range(b.page*25,b.page*25+24);if(r.error) throw r.error;return json({conversations:r.data??[],count:r.count}); }
    if(b.action==='messages') { const r=await db.from('crm_messages').select('*').eq('conversation_id',requireId()).order('created_at',{ascending:false}).range(b.page*50,b.page*50+49);if(r.error) throw r.error;return json({messages:(r.data??[]).reverse()}); }
    if(b.action==='conversation_update') {
      const p=z.object({control:z.enum(['ai','human']).optional(),status:z.enum(['open','waiting','resolved']).optional(),assigned_to:uuid.nullable().optional()}).parse(b.data);
      if(p.assigned_to){const a=await db.from('crm_administrators').select('user_id').eq('user_id',p.assigned_to).maybeSingle();if(!a.data)throw new CrmError(400,'Choose a CRM administrator');}
      const r=await db.from('crm_conversations').update(p).eq('id',requireId());if(r.error) throw r.error;await audit(db,'conversation.updated',user.id,undefined,'',{conversation_id:id,...p});return json({ok:true});
    }
    if(b.action==='reply') {
      const p=z.object({content:z.string().trim().min(1).max(4000),request_id:uuid}).parse(b.data);
      const c=await db.from('crm_conversations').select('control').eq('id',requireId()).single();if(!c.data||c.data.control!=='human')throw new CrmError(409,'Take over this conversation before replying');
      const r=await db.from('crm_messages').insert({conversation_id:id,...p,role:'human'});if(r.error&&r.error.code!=='23505')throw r.error;await db.from('crm_conversations').update({last_activity_at:new Date().toISOString(),status:'open'}).eq('id',id);return json({ok:true});
    }
    if(b.action==='keys') {const r=await db.from('crm_api_keys').select('id,name,key_prefix,scopes,active,expires_at,last_used_at,created_at').order('created_at',{ascending:false}).limit(100);if(r.error)throw r.error;return json({keys:r.data??[]});}
    if(b.action==='key_create') {
      const p=z.object({name:z.string().trim().min(1).max(100),scopes:z.array(z.enum(MUSE_SCOPES)).min(1).max(6),days:z.number().int().min(1).max(365).default(90)}).parse(b.data);
      const token='rw_muse_'+Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');
      const r=await db.from('crm_api_keys').insert({name:p.name,scopes:p.scopes,key_prefix:token.slice(0,16),key_hash:await hash(token),created_by:user.id,expires_at:new Date(Date.now()+p.days*86400000).toISOString()}).select('id').single();if(r.error)throw r.error;await audit(db,'api_key.created',user.id,undefined,'',{key_id:r.data.id});return json({token,id:r.data.id});
    }
    if(b.action==='key_revoke') {const r=await db.from('crm_api_keys').update({active:false}).eq('id',requireId());if(r.error)throw r.error;await audit(db,'api_key.revoked',user.id,undefined,'',{key_id:id});return json({ok:true});}
    if(b.action==='settings') {
      const p=z.object({public_chat_enabled:z.boolean().optional(),muse_enabled:z.boolean().optional(),visitor_per_minute:z.number().int().min(1).max(100).optional(),ip_per_hour:z.number().int().min(1).max(1000).optional(),muse_per_minute:z.number().int().min(1).max(1000).optional(),bulk_limit:z.number().int().min(1).max(100).optional(),daily_ai_limit:z.number().min(0).max(10000).optional(),monthly_ai_limit:z.number().min(0).max(100000).optional(),retention_days:z.number().int().min(7).max(365).optional(),target_industries:z.array(z.string().trim().min(1).max(100)).max(50).optional()}).strict().parse(b.data);
      const r=await db.from('crm_settings').update(p).eq('id',1);if(r.error)throw r.error;await audit(db,'settings.updated',user.id,undefined,'',p);return json({ok:true});
    }
    if(b.action==='campaigns') {const r=await db.from('crm_campaigns').select('*').order('created_at',{ascending:false}).range(b.page*25,b.page*25+24);if(r.error)throw r.error;return json({campaigns:r.data??[]});}
    if(b.action==='workflow_preview') {
      const r=await db.rpc('crm_workflow_preview',{p_page:b.page});if(r.error)throw r.error;return json({dry_run:true,marketing_sends_enabled:false,eligible:r.data});
    }
    if(b.action==='notification_resolve') {const r=await db.from('crm_notifications').update({resolved:true}).eq('id',requireId());if(r.error)throw r.error;return json({ok:true});}
    if(b.action==='campaign_save') {
      const p=z.object({name:z.string().trim().min(1).max(255),kind:z.enum(['campaign','workflow']).default('campaign'),config:z.object({template:z.string().max(10000),delay_hours:z.number().min(0),frequency_days:z.number().min(1),requires_consent:z.literal(true),dry_run:z.literal(true),exit_on:z.string().max(255)})}).parse(b.data);
      const r=id?await db.from('crm_campaigns').update({...p,status:'draft',approved_at:null,approved_by:null,approved_config_hash:null}).eq('id',id):await db.from('crm_campaigns').insert({...p,status:'draft'});if(r.error)throw r.error;await audit(db,'campaign.draft_saved',user.id);return json({ok:true});
    }
    if(b.action==='audit') {const r=await db.from('crm_activities').select('*',{count:'exact'}).order('created_at',{ascending:false}).range(b.page*25,b.page*25+24);if(r.error)throw r.error;return json({activities:r.data??[],count:r.count});}
    if(b.action==='delete_conversation') {const r=await db.from('crm_conversations').delete().eq('id',requireId());if(r.error)throw r.error;await audit(db,'conversation.deleted',user.id,undefined,'',{conversation_id:id});return json({ok:true});}
    if(b.action==='customer_sync') {
      const p=await db.from('profiles').select('user_id,org_id,full_name,email,signup_source_path').not('org_id','is',null).order('created_at').range(b.page*25,b.page*25+24);if(p.error)throw p.error;
      let synced=0;const conflicts:string[]=[];
      for(const v of p.data??[]){
        const u=await db.auth.admin.getUserById(v.user_id);if(!u.data.user?.email_confirmed_at)continue;
        const o=await db.from('organizations').select('name').eq('id',v.org_id).single();
        const existing=await db.from('crm_records').select('id,org_id').eq('email',v.email?.toLowerCase()??'').maybeSingle();
        if(existing.data?.org_id&&existing.data.org_id!==v.org_id){conflicts.push('Duplicate customer email requires review');continue;}
        const purchases=await db.from('credit_transactions').select('id',{count:'exact',head:true}).eq('org_id',v.org_id).eq('type','purchase');
        const r=await db.from('crm_records').upsert({...(existing.data?{id:existing.data.id}:{}),business_name:o.data?.name??'',contact_name:v.full_name,email:u.data.user.email?.toLowerCase(),org_id:v.org_id,account_user_id:v.user_id,stage:verifiedStage(purchases.count??0),source:v.signup_source_path??'registration',updated_at:new Date().toISOString()},{onConflict:'org_id'});if(!r.error)synced++;
      }
      await audit(db,'customers.synced',user.id,undefined,'',{synced,page:b.page});return json({synced,conflicts,hasMore:(p.data?.length??0)===25});
    }
    if(b.action==='payments_sync') {
      const secret=Deno.env.get('STRIPE_SECRET_KEY');if(!secret)throw new CrmError(503,'Payment reporting is not configured');
      const rows=await db.from('credit_transactions').select('org_id,reference_id,credits_delta,created_at').eq('type','purchase').order('created_at',{ascending:false}).range(b.page*25,b.page*25+24);if(rows.error)throw rows.error;
      let verified=0;const discrepancies:unknown[]=[];
      for(const row of rows.data??[]){
        if(!row.reference_id?.startsWith('cs_'))continue;
        const r=await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(row.reference_id)}`,{headers:{Authorization:`Bearer ${secret}`}});if(!r.ok)continue;
        const s=z.object({id:z.string(),payment_status:z.string(),amount_total:z.number(),currency:z.string(),created:z.number(),metadata:z.record(z.string()).nullable()}).safeParse(await r.json());if(!s.success||s.data.payment_status!=='paid'||s.data.metadata?.org_id!==row.org_id)continue;
        const rec=await db.from('crm_records').select('id,source').eq('org_id',row.org_id).maybeSingle();
        if(Number(s.data.metadata?.credits)!==row.credits_delta)discrepancies.push({session:s.data.id,paidCents:s.data.amount_total,metadataCredits:s.data.metadata?.credits,ledgerCredits:row.credits_delta});
        const e=await db.from('crm_payment_events').upsert({id:s.data.id,record_id:rec.data?.id,org_id:row.org_id,amount_cents:s.data.amount_total,currency:s.data.currency,credits:row.credits_delta,paid_at:new Date(s.data.created*1000).toISOString(),attribution:{source:rec.data?.source??'unknown'}},{onConflict:'id'});if(!e.error)verified++;
        const count=await db.from('crm_payment_events').select('id',{count:'exact',head:true}).eq('org_id',row.org_id);if(rec.data)await db.from('crm_records').update({stage:verifiedStage(count.count??0)}).eq('id',rec.data.id);
      }
      await audit(db,'payments.verified',user.id,undefined,'',{verified,discrepancies});return json({verified,discrepancies,hasMore:(rows.data?.length??0)===25});
    }
    throw new CrmError(400,'Unknown CRM action');
  }catch(e){return failure(e);}
});