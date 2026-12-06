import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { PDFDocument } from 'npm:pdf-lib@1.17.1';
import { createSignatureService } from './service.ts';
import { hashPdf } from './signed-pdf.ts';
const ORG='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', REQ='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', USER='cccccccc-cccc-4ccc-8ccc-cccccccccccc', RID='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
async function setup(status='sent', failEmail=false) {
 const pdf=await PDFDocument.create();pdf.addPage([612,792]);const source=await pdf.save();
 const row:any={id:REQ,org_id:ORG,created_by:USER,title:'QA waiver',status,signing_order:'parallel',message:'',source_storage_key:`${ORG}/${REQ}/source.pdf`,source_sha256:await hashPdf(source),sent_at:'2026-12-06T11:00:00Z',completed_at:'2026-12-06T11:10:00Z',final_storage_key:null,
  esign_recipients:[{id:RID,name:'Jane López',email:'guest@example.com',status:status==='completed'?'signed':'sent',signed_at:'2026-12-06T11:10:00Z',consent_text:'I agree',ip_address:'203.0.113.1',user_agent:'QA'}],esign_fields:[]};
 const dispatches=new Map<string,any>(),files=new Map<string,Uint8Array>([[row.source_storage_key,source]]),emails:any[]=[];let enabled=true,attempts=0;
 const json=(body:unknown,code=200)=>new Response(JSON.stringify(body),{status:code,headers:{'Content-Type':'application/json'}});
 const fetcher:typeof fetch=async (input,init)=>{
  const url=new URL(input instanceof Request?input.url:String(input)),path=url.pathname,method=init?.method??'GET';
  const body=typeof init?.body==='string'?JSON.parse(init.body):null;
  if(path.includes('/storage/v1/object/sign/'))return json({signedURL:'/object/sign/esign-documents/signed.pdf?token=private'});
  if(path.includes('/storage/v1/object/esign-documents/')){
   const key=decodeURIComponent(path.split('/esign-documents/')[1]);
   if(method==='POST'){const bytes=init?.body as Uint8Array;files.set(key,bytes);return json({Key:key});}
   const bytes=files.get(key);return bytes?new Response(Uint8Array.from(bytes),{headers:{'Content-Type':'application/pdf'}}):json({error:'Not found'},404);
  }
  if(path.endsWith('/functions/v1/send-transactional-email')){attempts++;if(failEmail)return json({error:'Provider unavailable'},503);emails.push(body);return json({success:true,queued:true});}
  if(path.endsWith('/rest/v1/esign_requests'))return json({...row});
  if(path.endsWith('/rest/v1/esign_settings'))return json({enabled});
  if(path.endsWith('/rest/v1/esign_recipient_tokens'))return json({token:'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',request_id:REQ,recipient_id:RID});
  if(path.endsWith('/rest/v1/suppressed_emails'))return json([]);
  if(path.endsWith('/rest/v1/organizations'))return json({name:'QA Rentals'});
  if(path.endsWith('/rest/v1/user_roles'))return json([{user_id:USER}]);
  if(path.endsWith('/rest/v1/profiles'))return json([{email:'OWNER@example.com'}]);
  if(path.endsWith('/rest/v1/esign_email_dispatches')){
   if(method==='POST'){if(dispatches.has(body.message_id))return json({code:'23505'},409);dispatches.set(body.message_id,{...body,status:'queued',updated_at:new Date().toISOString()});return json(null,201);}
   const id=url.searchParams.get('message_id')?.replace(/^eq\./,'')??'',item=dispatches.get(id);
   if(method==='PATCH'){
    if(!item)return json([]);
    if(url.searchParams.has('or')&&!['queued','failed'].includes(item.status))return json([]);
    Object.assign(item,body);return json([{message_id:id}]);
   }
   return json([...dispatches.values()]);
  }
  if(path.endsWith('/rest/v1/rpc/esign_finalize')){row.final_storage_key??=body.p_storage_key;return json({outcome:'finalized',storage_key:row.final_storage_key});}
  if(path.endsWith('/rest/v1/rpc/esign_send')){row.status='sent';return json({outcome:'sent',notify:[{token:'must-not-leak'}]});}
  if(path.endsWith('/rest/v1/rpc/esign_recipient_sign')){row.status='completed';return json({outcome:'completed',request_id:REQ,org_id:ORG,notify:[]});}
  throw new Error(`Unhandled test path: ${method} ${path}`);
 };
 const db=createClient('https://esign.test','service-only-test-key',{global:{fetch:fetcher},auth:{persistSession:false,autoRefreshToken:false}});
 return {service:createSignatureService(db),row,emails,dispatches,files,setEnabled:(v:boolean)=>{enabled=v;},getAttempts:()=>attempts};
}
Deno.test('concurrent invitation retries enqueue only one privately addressed message',async()=>{
 const t=await setup();await Promise.all([t.service.reconcile(REQ),t.service.reconcile(REQ),t.service.reconcile(REQ)]);
 assertEquals(t.emails.length,1);assertEquals(t.emails[0].recipientEmail,'guest@example.com');
 assertEquals(t.emails[0].templateData.actionUrl,'https://www.rentalwaivers.com/esign/sign/eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee');
 assertEquals([...t.dispatches.values()][0].status,'enqueued');
});
Deno.test('completion persists one immutable PDF and emails guest plus account owner once',async()=>{
 const t=await setup('completed');await Promise.all([t.service.reconcile(REQ),t.service.reconcile(REQ)]);await t.service.reconcile(REQ);
 assertEquals(t.emails.map(e=>e.recipientEmail).sort(),['guest@example.com','owner@example.com']);
 assertEquals(t.emails.every(e=>e.templateData.kind==='completed'),true);
 assertEquals(t.files.has(t.row.final_storage_key),true);
 assertEquals(t.row.final_storage_key.includes('/signed-'),true);
});
Deno.test('email outage remains retryable and is never recorded as successful delivery',async()=>{
 const t=await setup('sent',true);try{await t.service.reconcile(REQ);}catch{/* expected */}
 assertEquals([...t.dispatches.values()][0].status,'failed');assertEquals(t.emails.length,0);assertEquals(t.getAttempts(),1);
});
Deno.test('disabled organization cannot reveal a guest document or send invitations',async()=>{
 const t=await setup();t.setEnabled(false);await t.service.reconcile(REQ);
 assertEquals(t.emails.length,0);assertEquals(await t.service.guest('recipient_open','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',{},false,'','',''),{outcome:'unavailable'});
});
Deno.test('sender receives no private recipient tokens',async()=>{
 const t=await setup();assertEquals(await t.service.send(USER,ORG,REQ),{outcome:'sent',status:'sent'});
});
Deno.test('organization ownership is checked before send and email',async()=>{
 const t=await setup();assertEquals(await t.service.send(USER,'other-org',REQ),{outcome:'forbidden'});assertEquals(t.emails.length,0);
});

Deno.test('sequential signing invites the next recipient only after their turn starts',async()=>{
 const t=await setup();t.row.signing_order='sequential';
 t.row.esign_recipients.push({...t.row.esign_recipients[0],id:'next',email:'next@example.com',status:'pending'});
 await t.service.reconcile(REQ);assertEquals(t.emails.map(e=>e.recipientEmail),['guest@example.com']);
 t.row.esign_recipients[0].status='signed';t.row.esign_recipients[1].status='sent';t.row.status='partially_signed';
 await t.service.reconcile(REQ);assertEquals(t.emails.map(e=>e.recipientEmail),['guest@example.com','next@example.com']);
});
Deno.test('a void notice reaches invited recipients but never contacts a sequential recipient who was not invited',async()=>{
 const t=await setup('voided');t.row.esign_recipients.push({...t.row.esign_recipients[0],id:'next',email:'not-invited@example.com',status:'pending'});
 await t.service.reconcile(REQ);assertEquals(t.emails.map(e=>e.recipientEmail).sort(),['guest@example.com','owner@example.com']);
 assertEquals(t.emails.every(e=>e.templateData.kind==='voided'),true);
});
