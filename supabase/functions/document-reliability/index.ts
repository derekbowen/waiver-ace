import { isTrustedServiceBearer } from '../_shared/service-auth.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3.25.76';
import { PDFDocument } from 'npm:pdf-lib@1.17.1';
import { ensureWaiverDocument } from '../_shared/waiver-document.ts';
import { sha256 } from '../_shared/canonical-pdf.ts';
Deno.serve(async req=>{
 const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...corsHeaders,'Content-Type':'application/json'}});
 if(req.method==='OPTIONS')return new Response('ok',{headers:corsHeaders});
 try {
  const url=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');if(!url || !key)return reply({error:'Configuration unavailable'},500);
  const client=createClient(url,key); const token=req.headers.get('authorization')?.replace(/^Bearer /,'');if(!token)return reply({error:'Unauthorized'},401);
  const service=await isTrustedServiceBearer(url,key,token);
  const {data:auth,error}=service?{data:{user:null},error:null}:await client.auth.getUser(token);if(!service && (error || !auth.user))return reply({error:'Unauthorized'},401);
  const parsed=z.object({mode:z.enum(['audit','recover']),envelope_id:z.string().uuid().optional(),offset:z.number().int().min(0).default(0)}).parse(await req.json());
  if(parsed.mode==='recover' && !parsed.envelope_id)return reply({error:'Explicit waiver ID required for reconstruction'},400);
  const {data:roles,error:roleError}=service?{data:[],error:null}:await client.from('user_roles').select('org_id').eq('user_id',auth.user?.id).eq('role','admin');if(roleError)throw roleError;
  const orgs=(roles || []).map(r=>r.org_id);if(!service && !orgs.length)return reply({error:'Admin required'},403);
  let q=client.from('envelopes').select('*,template_versions(content,version,template_id)').or('status.eq.completed,status.eq.signed,is_group_waiver.eq.true').order('id');
  if(!service)q=q.in('org_id',orgs);
  if(parsed.envelope_id)q=q.eq('id',parsed.envelope_id);
  const {data:rows,error:rowError}=await q.range(parsed.offset,parsed.offset+19);if(rowError)throw rowError;
  const results=[];
  for(const e of rows || []) {
   let key=e.pdf_storage_key;
   if(parsed.mode==='recover')key=await ensureWaiverDocument(client,e,'owner-approved-reconstruction');
   if(!key){results.push({id:e.id,issue:'missing_reference'});continue;}
   const {data:file,error:fileError}=await client.storage.from('waiver-pdfs').download(key);
   if(fileError || !file){results.push({id:e.id,issue:'missing_file'});continue;}
   const bytes=new Uint8Array(await file.arrayBuffer());
   try {
    const pdf=await PDFDocument.load(bytes,{updateMetadata:false}); const raw=new TextDecoder('latin1').decode(bytes);const hash=await sha256(bytes);
    const issues=[];if(raw.includes('[content continues...]'))issues.push('confirmed_truncation');if(e.pdf_hash && e.pdf_hash!==hash && parsed.mode!=='recover')issues.push('hash_mismatch');
    results.push({id:e.id,issues,pages:pdf.getPageCount(),bytes:bytes.length,canonical:pdf.getProducer()==='RentalWaivers canonical v1',text_completeness:pdf.getProducer()==='RentalWaivers canonical v1'?'canonical_generation':'requires_extracted_text_review'});
   }catch{results.push({id:e.id,issue:'invalid_pdf'});}
  }
  return reply({results,next_offset:(rows?.length || 0)===20?parsed.offset+20:null});
 }catch(error){console.error('Document reliability failed',error);return reply({error:error instanceof z.ZodError?'Invalid request':'Document reliability operation failed'},error instanceof z.ZodError?400:500);}
});
