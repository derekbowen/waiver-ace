import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { adminDb, json, failure, CrmError, z } from '../_shared/crm-server.ts';
import { verifyEmailitSignature } from '../_shared/crm-policy.ts';
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:corsHeaders});
 try{
  if(req.method!=='POST')throw new CrmError(405,'Use POST');
  const secret=Deno.env.get('EMAILIT_CRM_WEBHOOK_SECRET');if(!secret)throw new CrmError(503,'Webhook verification is not configured');
  const raw=await req.text();if(raw.length>256000)throw new CrmError(413,'Request too large');
  if(!await verifyEmailitSignature(raw,req.headers.get('x-emailit-signature'),req.headers.get('x-emailit-timestamp'),secret))throw new CrmError(401,'Invalid webhook signature');
  const events=z.array(z.object({id:z.string().min(1).max(255),type:z.string().max(100),data:z.object({object:z.record(z.unknown())})})).max(100).parse(JSON.parse(raw));
  const db=adminDb();
  for(const e of events){
    const o=e.data.object;const emails=z.array(z.string().email()).safeParse(Array.isArray(o.to)?o.to:[o.email??o.to]);
    for(const email of emails.success?emails.data:[]){
      const record=await db.from('crm_records').select('id').eq('email',email.toLowerCase()).maybeSingle();
      const saved=await db.from('crm_email_events').upsert({id:`${e.id}:${email.toLowerCase()}`,type:e.type,record_id:record.data?.id,provider_id:typeof o.id==='string'?o.id:null,metadata:{email:email.toLowerCase()}},{onConflict:'id',ignoreDuplicates:true});if(saved.error)throw saved.error;
      if(['subscriber.unsubscribed','contact.unsubscribed','email.complained','email.bounced'].includes(e.type)){
        const u=await db.from('crm_records').update({marketing_consent:'opted_out',consent_source:`Emailit ${e.type}`,consent_at:new Date().toISOString()}).eq('email',email.toLowerCase());if(u.error)throw u.error;
        if(e.type==='email.complained'||e.type==='email.bounced'){const v=await db.from('suppressed_emails').upsert({email:email.toLowerCase(),reason:e.type,metadata:{provider_event_id:e.id}},{onConflict:'email',ignoreDuplicates:true});if(v.error)throw v.error;}
      }
    }
  }
  return json({received:true});
 }catch(e){return failure(e);}
});