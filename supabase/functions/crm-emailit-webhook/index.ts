import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { adminDb, json, failure, CrmError, z } from '../_shared/crm-server.ts';
import { verifyRawEmailitSignature,eventObject,inboundRecipient,outboundIdentity,rentalWaiversSender,OUTBOUND_EVENTS,persistRelevantEvent } from '../_shared/crm-email-policy.ts';
import { emailitProvider } from '../_shared/crm-email-provider.ts';
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:corsHeaders});
 try{
  if(req.method!=='POST')throw new CrmError(405,'Use POST');
  const secret=Deno.env.get('EMAILIT_CRM_WEBHOOK_SECRET');if(!secret)throw new CrmError(503,'Webhook verification is not configured');
  const raw=new Uint8Array(await req.arrayBuffer());if(raw.length>256000)throw new CrmError(413,'Request too large');
  if(!await verifyRawEmailitSignature(raw,req.headers.get('x-emailit-signature'),req.headers.get('x-emailit-timestamp'),secret))throw new CrmError(401,'Invalid webhook signature');
  let parsed:unknown;try{parsed=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));}catch{throw new CrmError(400,'Invalid JSON');}
  const events=z.array(z.object({event_id:z.string().min(1).max(255),type:z.string().max(100),object:z.record(z.unknown()).optional(),data:z.object({object:z.record(z.unknown())}).optional()})).max(100).parse(parsed);
  const db=adminDb();
  let processed=0,ignored=0;
  for(const e of events){
    const o=eventObject(e);let identity=outboundIdentity(e);let subject='',body='',inReplyTo:string|null=null;
    if(e.type==='email.received'){
      const recipient=inboundRecipient(e);if(!recipient){ignored++;continue;}
      const route=await db.from('crm_email_routes').select('conversation_id,record_id').eq('reply_address',recipient).eq('active',true).maybeSingle();if(route.error)throw route.error;
      if(!route.data){ignored++;continue;}
      const conv=await db.from('crm_conversations').select('record_id,expires_at').eq('id',route.data.conversation_id).maybeSingle();if(conv.error)throw conv.error;
      if(!conv.data||conv.data.record_id!==route.data.record_id||Date.parse(conv.data.expires_at)<=Date.now()){ignored++;continue;}
      const controls=await db.from('crm_email_settings').select('*').eq('id',1).single();if(controls.error)throw controls.error;
      if(controls.data.suspended||!controls.data.inbound_enabled||!controls.data.dns_verified_at||!controls.data.webhook_verified_at||!controls.data.webhook_configured_at)throw new CrmError(503,'Inbound processing is disabled pending verified configuration');
      const duplicate=await db.from('crm_email_events').select('id').eq('id',e.event_id).maybeSingle();if(duplicate.error)throw duplicate.error;if(duplicate.data){processed++;continue;}
      const id=z.string().regex(/^em_[a-zA-Z0-9]+$/).parse(o.id);
      // Only a verified, stored reply route permits provider reads. Unrelated mail is never fetched.
      const meta=z.object({id:z.string(),type:z.literal('inbound'),from:z.string(),to:z.string(),subject:z.string().nullable().optional(),headers:z.record(z.unknown()).nullable().optional()}).parse(await emailitProvider(`/emails/${encodeURIComponent(id)}/meta`));
      identity=outboundIdentity({event_id:e.event_id,type:e.type,object:meta});
      if(meta.id!==id||identity.recipient!==recipient){ignored++;continue;}
      const header=Object.entries(meta.headers??{}).find(([name])=>name.toLowerCase()==='in-reply-to')?.[1];inReplyTo=typeof header==='string'?header.slice(0,500):null;
      const content=z.object({text:z.string().nullable(),html:z.string().nullable()}).parse(await emailitProvider(`/emails/${encodeURIComponent(id)}/body`));
      // Never render sender HTML or load attachments/tracking resources; no AI or automatic reply calls exist here.
      subject=(meta.subject??'').slice(0,500);body=(content.text??'HTML-only reply received; review the original in Emailit.').slice(0,20000);
    }else{
      if(!OUTBOUND_EVENTS.some(t=>t===e.type)||!rentalWaiversSender(identity.sender)||!identity.id){ignored++;continue;}
      const owned=await db.from('crm_email_messages').select('id').eq('provider_id',identity.id).eq('direction','outbound').eq('sender',identity.sender).eq('recipient',identity.recipient??'').maybeSingle();if(owned.error)throw owned.error;
      if(!owned.data){ignored++;continue;}
    }
    if(!identity.id||!identity.sender||!identity.recipient){ignored++;continue;}
    await persistRelevantEvent(async()=>await db.rpc('crm_process_email_event',{p_event:{event_id:e.event_id,type:e.type,provider_id:identity.id,sender:identity.sender,recipient:identity.recipient,subject,body,in_reply_to:inReplyTo}}));processed++;
  }
  // No unrelated payload, addresses, subjects, IDs or message contents are retained.
  const health=await db.rpc('crm_note_email_webhook',{p_ignored:ignored});
  if(health.error&&processed)throw health.error;
  return json({received:true,processed,ignored});
 }catch(e){return failure(e);}
});