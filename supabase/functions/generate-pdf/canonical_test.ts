import { assertEquals, assert } from 'https://deno.land/std@0.168.0/testing/asserts.ts';
import { PDFDocument } from 'npm:pdf-lib@1.17.1';
import { buildCanonicalPdf, evidenceHash } from '../_shared/canonical-pdf.ts';
const evidence={id:'qa',org_id:'qa',signer_name:'Zoë García',signer_email:'qa@example.com',signed_at:'2026-03-10T06:50:14Z',payload:{booking_id:'123'},signature_data:{full_name:'Zoë García',minors:[{name:'José García',age:0}],agreed_to_electronic_signing:true},template_versions:{content:{body:'Clause '.repeat(6000)+' FINAL CLAUSE'},version:1,template_id:'qa'}};
Deno.test('canonical preserves long multipage agreements and original signing timestamp',async()=>{
 const result=await buildCanonicalPdf(evidence,[],'QA','QA Agreement','2026-11-28T00:00:00Z');const doc=await PDFDocument.load(result.bytes,{updateMetadata:false});assert(result.pageCount>5);assertEquals(doc.getCreationDate()?.toISOString(),'2026-03-10T06:50:14.000Z');assertEquals(doc.getModificationDate()?.toISOString(),'2026-11-28T00:00:00.000Z');
});
Deno.test('canonical supports international characters and group signatures',async()=>{
 const names='Zoë García Ελληνικά Кириллица 中文 日本語 العربية हिन्दी';
 const result=await buildCanonicalPdf({...evidence,template_versions:{...evidence.template_versions,content:{body:names}}},[{id:'one',signer_name:names,signer_email:'qa@example.com',signed_at:evidence.signed_at,signature_data:{minors:[{name:'José',age:0}]}}],'QA',names,'2026-11-28T00:00:00Z');assert(result.bytes.length>1000);assert(result.pageCount>=1);
});
Deno.test('canonical evidence identity is stable and changes for every additional signature',async()=>{
 assertEquals(await evidenceHash(evidence,[]),await evidenceHash({...evidence,payload:{booking_id:'123'}},[]));assert(await evidenceHash(evidence,[])!==await evidenceHash(evidence,[{id:'two',signer_name:'Second',signed_at:evidence.signed_at}]));
});
