import { assertEquals, assertRejects } from 'https://deno.land/std@0.168.0/testing/asserts.ts';
import { preserveOriginalDocument } from '../_shared/original-document.ts';
import { sha256 } from '../_shared/canonical-pdf.ts';

Deno.test('original document preservation records the exact bytes without overwriting the file',async()=>{
  const bytes=new TextEncoder().encode('original signed PDF bytes');let saved:any;let options:any;
  const client={storage:{from:()=>({download:async()=>({data:new Blob([bytes]),error:null})})},from:()=>({upsert:async(row:any,opts:any)=>{saved=row;options=opts;return {error:null};},select:()=>({eq:()=>({eq:()=>({single:async()=>({data:saved,error:null})})})})})};
  const result=await preserveOriginalDocument(client,{id:'one',org_id:'org',pdf_storage_key:'original.pdf',pdf_hash:'recorded-hash'},'original.pdf');
  assertEquals(result.observed_sha256,await sha256(bytes));assertEquals(result.recorded_sha256,'recorded-hash');assertEquals(options.ignoreDuplicates,true);assertEquals(result.file_size,25);
});
Deno.test('original document preservation fails when a stored fingerprint changes',async()=>{
  const client={storage:{from:()=>({download:async()=>({data:new Blob(['changed']),error:null})})},from:()=>({upsert:async()=>({error:null}),select:()=>({eq:()=>({eq:()=>({single:async()=>({data:{observed_sha256:'original-hash'},error:null})})})})})};
  await assertRejects(()=>preserveOriginalDocument(client,{id:'one',org_id:'org'},'original.pdf'),Error,'fingerprint changed');
});
Deno.test('missing originals cannot be reported as preserved',async()=>{
  const client={storage:{from:()=>({download:async()=>({data:null,error:new Error('missing')})})}};
  await assertRejects(()=>preserveOriginalDocument(client,{id:'one',org_id:'org'},'missing.pdf'),Error,'preservation cannot be verified');
});