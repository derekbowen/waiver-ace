import { assertEquals, assertRejects } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { PDFDocument, StandardFonts, degrees } from 'npm:pdf-lib@1.17.1';
import { buildSignedPdf, hashPdf, pageTransform, type SignedEvidence } from './signed-pdf.ts';
async function fixture() {
  const doc = await PDFDocument.create(); const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const rotation of [0,90,180,270]) {
    const p=doc.addPage([612,792]);p.setRotation(degrees(rotation));p.drawText(`Original legal text for rotation ${rotation}`,{x:40,y:600,font,size:14});
  }
  const bytes=await doc.save();
  const evidence:SignedEvidence={id:'11111111-1111-4111-8111-111111111111',title:'QA rental waiver',source_sha256:await hashPdf(bytes),sent_at:'2026-12-06T11:00:00Z',completed_at:'2026-12-06T11:10:00Z',
    esign_recipients:[{id:'r1',name:'Jane López',email:'jane@example.com',signed_at:'2026-12-06T11:10:00Z',consent_text:'I agree to electronic signing',ip_address:'203.0.113.1',user_agent:'QA browser'}],
    esign_fields:[0,1,2,3].map((n)=>({id:`f${n}`,recipient_id:'r1',page:n+1,type:'signature',x:.1,y:.2,w:.4,h:.06,value:{kind:'typed',text:'Jane López'}}))};
  return {bytes,evidence};
}
Deno.test('clockwise PDF rotation is normalized without moving signature coordinates',()=>{
  assertEquals(pageTransform(0,612,792),{width:612,height:792,x:0,y:0,rotation:0});
  assertEquals(pageTransform(90,612,792),{width:792,height:612,x:0,y:612,rotation:-90});
  assertEquals(pageTransform(180,612,792),{width:612,height:792,x:612,y:792,rotation:-180});
  assertEquals(pageTransform(270,612,792),{width:792,height:612,x:792,y:0,rotation:-270});
});
Deno.test('signed PDF keeps every source page and appends readable evidence',async()=>{
  const {bytes,evidence}=await fixture();const result=await buildSignedPdf(bytes,evidence);const pdf=await PDFDocument.load(result);
  assertEquals(pdf.getPageCount(),5);assertEquals(pdf.getPages().slice(0,4).map(p=>p.getSize()),[{width:612,height:792},{width:792,height:612},{width:612,height:792},{width:792,height:612}]);
  assertEquals(pdf.getPages().map(p=>p.getRotation().angle),[0,0,0,0,0]);
  await Deno.writeFile('/tmp/esign-signed-qa.pdf',result);
});
Deno.test('a modified source never produces a signed PDF',async()=>{
  const {bytes,evidence}=await fixture();await assertRejects(()=>buildSignedPdf(bytes,{...evidence,source_sha256:'b'.repeat(64)}),Error,'integrity');
});
Deno.test('invalid drawn PNG is rejected before signatures can be committed',async()=>{
  const {bytes,evidence}=await fixture();evidence.esign_fields[0].value={kind:'drawn',data:'data:image/png;base64,bm90YW5pbWFnZQ=='};
  await assertRejects(()=>buildSignedPdf(bytes,evidence,false),Error,'draw your signature again');
});
Deno.test('a field too small to contain its text fails instead of truncating evidence',async()=>{
  const {bytes,evidence}=await fixture();evidence.esign_fields[0].value={kind:'typed',text:'A'.repeat(120)};evidence.esign_fields[0].w=.02;
  await assertRejects(()=>buildSignedPdf(bytes,evidence,false),Error,'too long');
});
