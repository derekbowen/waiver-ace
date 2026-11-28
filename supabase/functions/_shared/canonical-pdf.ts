import { PDFDocument, PDFFont, rgb } from 'npm:pdf-lib@1.17.1';
import * as fontkit from 'npm:fontkit@2.0.4';
import { fontData } from './pdf-fonts.ts';
import cjkAsset from './cjk-font.asset.json' with { type: 'json' };
import { renderWaiverTemplate } from './renderWaiver.ts';
import { driverVerificationLines } from './driverVerification.ts';

export interface PdfEvidence {
  id: string; org_id: string; signer_name?: string | null; signer_email: string;
  signed_at?: string | null; signature_data?: Record<string, any> | null;
  payload?: Record<string, any> | null; ip_address?: string | null; user_agent?: string | null;
  template_versions: { content: Record<string, any>; version: number; template_id: string };
}
export interface PdfSigner { id: string; signer_name: string; signer_email?: string | null; signed_at: string; initials?: string | null; signature_data?: Record<string, any> | null; ip_address?: string | null; user_agent?: string | null }
const decodedFonts = new Map<number, Uint8Array>();
// pdf-lib's subset API predates fontkit 2's synchronous encoder; keep modern shaping
// while adapting only its stream-shaped subset interface.
const pdfFontkit = { create(bytes:Uint8Array) {
  const font:any=fontkit.create(bytes);
  const original=font.createSubset.bind(font);
  font.createSubset=()=>{
    const subset=original();
    subset.encodeStream=()=>{
      const handlers:Record<string,(value?:Uint8Array|unknown)=>void>={};
      const stream={on(event:string,handler:(value?:Uint8Array|unknown)=>void){handlers[event]=handler;return stream;}};
      queueMicrotask(()=>{try{handlers.data?.(subset.encode());handlers.end?.();}catch(error){handlers.error?.(error);}});
      return stream;
    };
    return subset;
  };
  return font;
} };
async function fontBytes(index: number) {
  const cached = decodedFonts.get(index); if (cached) return cached;
  if(index===4){
    const response=await fetch('https://www.rentalwaivers.com'+cjkAsset.url);
    if(!response.ok)throw new Error('International font unavailable; PDF not finalized');
    const bytes=new Uint8Array(await response.arrayBuffer());
    decodedFonts.set(index,bytes); return bytes;
  }
  const zipped = Uint8Array.from(atob(fontData[index]), c => c.charCodeAt(0));
  const stream = new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  decodedFonts.set(index, bytes); return bytes;
}
export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>JSON.stringify(k)+':'+stableJson(v)).join(',') + '}';
  return JSON.stringify(value) ?? 'null';
}
export async function sha256(bytes: Uint8Array) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', Uint8Array.from(bytes))), b=>b.toString(16).padStart(2,'0')).join('');
}
export async function evidenceHash(e: PdfEvidence, signers: PdfSigner[]) {
  return sha256(new TextEncoder().encode(stableJson({ renderer_revision:'canonical-v2-authoritative-time',id:e.id,template:e.template_versions,payload:e.payload,signature:e.signature_data,signed_at:e.signed_at,signer_name:e.signer_name,signer_email:e.signer_email,signers })));
}
export async function buildCanonicalPdf(e: PdfEvidence, signers: PdfSigner[], orgName: string, title: string, reconstructedAt: string) {
  const pdf = await PDFDocument.create(); pdf.registerFontkit(pdfFontkit);
  const fonts: PDFFont[] = [];
  const supports: Set<number>[] = [];
  async function loadFont(i:number) { const f=await pdf.embedFont(await fontBytes(i), {subset:true}); fonts[i]=f; supports[i]=new Set(f.getCharacterSet()); }
  await loadFont(0);
  const chosenFonts=new Map<number,PDFFont>();
  const widths=new Map<string,number>();
  async function choose(char:string) {
    const cp=char.codePointAt(0) ?? 32;
    const chosen=chosenFonts.get(cp);if(chosen)return chosen;
    for(let i=0;i<5;i++) { if(!fonts[i]) await loadFont(i); if(supports[i].has(cp)){chosenFonts.set(cp,fonts[i]);return fonts[i];} }
    throw new Error(`Unsupported Unicode character U+${cp.toString(16)}; document not finalized`);
  }
  let page=pdf.addPage([612,792]); let y=742;
  const pages=[page];
  const newPage=()=>{page=pdf.addPage([612,792]);pages.push(page);y=742;};
  async function text(value:unknown) {
    for (const paragraph of String(value ?? '').normalize('NFC').replace(/\t/g,'    ').split(/\r?\n/)) {
      if(y<64)newPage();
      let runs: {font:PDFFont;text:string}[]=[]; let lineWidth=0;
      const flush=()=>{let x=48;for(const r of runs){page.drawText(r.text,{x,y,size:10,font:r.font,color:rgb(0.1,0.1,0.1)});x+=r.font.widthOfTextAtSize(r.text,10);}runs=[];lineWidth=0;};
      // Wrap unbroken CJK/IDs while drawing complete script runs for contextual shaping.
      for(const ch of paragraph) {
        if(/[\u0000-\u001f\u007f-\u009f]/.test(ch))continue;
        const font=await choose(ch); let width=widths.get(ch);if(width===undefined){width=font.widthOfTextAtSize(ch,10);widths.set(ch,width);}
        if(lineWidth+width>516) { flush();y-=15;if(y<64)newPage(); }
        const last=runs.at(-1);if(last?.font===font)last.text+=ch;else runs.push({font,text:ch});lineWidth+=width;
      }
      flush();
      y-=15;
    }
  }
  async function signature(s:Record<string,any>, name:string, email:string, signedAt:string, ip:string, agent:string) {
    await text('\nSIGNATURE'); await text(`Full Name: ${s.full_name || name}`); await text(`Email: ${email}`);
    await text(`Initials: ${s.initials || ''}`); await text(`Signed at (UTC): ${signedAt}`);
    if(s.signed_at_utc && s.signed_at_utc!==signedAt)await text(`Signer-reported time (UTC): ${s.signed_at_utc}`);
    await text(`IP Address: ${ip}`); await text(`User Agent: ${agent}`);
    await text(`Electronic Consent: ${s.agreed_to_electronic_signing ? 'Yes' : 'Not recorded'}`);
    if(s.consent_text)await text(s.consent_text);
    for(const line of driverVerificationLines(s.driver_verification)) await text(line);
    for(const m of Array.isArray(s.minors)?s.minors:[]) await text(`Minor: ${m.name || [m.first_name,m.last_name].filter(Boolean).join(' ')}${m.age!==undefined && m.age!==''?` (age ${m.age})`:''}`);
    if(s.guardian_consent_text)await text(s.guardian_consent_text);
    if(s.signature_image) {
      const match=/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(s.signature_image);
      if(!match || match[2].length>4000000)throw new Error('Invalid preserved signature image');
      const bytes=Uint8Array.from(atob(match[2]),c=>c.charCodeAt(0));
      const image=match[1]==='png'?await pdf.embedPng(bytes):await pdf.embedJpg(bytes);
      const scale=Math.min(240/image.width,80/image.height); const h=image.height*scale;
      if(y-h<64)newPage(); page.drawImage(image,{x:48,y:y-h,width:image.width*scale,height:h});y-=h+15;
    }
  }
  const s=e.signature_data || {}; const payload=e.payload || {};
  await text(`Organization: ${orgName}\nDocument: ${title}\nWaiver ID: ${e.id}\nTemplate version: ${e.template_versions.version}\nReconstructed at (UTC): ${reconstructedAt}`);
  const date=payload.rental_date || e.signed_at?.slice(0,10) || '';
  await text('\n'+renderWaiverTemplate(e.template_versions.content.body || '',payload,{customer_name:s.full_name || e.signer_name || '',date,rental_date:date,minor_names:s.minor_names || 'None'}));
  await text('\nCUSTOM FIELDS\n'+stableJson(payload));
  if(e.signed_at)await signature(s,e.signer_name || '',e.signer_email,e.signed_at,e.ip_address || '',e.user_agent || '');
  for(const g of signers) await signature({...g.signature_data,initials:g.initials},g.signer_name,g.signer_email || '',g.signed_at,g.ip_address || '',g.user_agent || '');
  // Exact original snapshot and evidence are attachments, never a replacement for readable legal text.
  await pdf.attach(new TextEncoder().encode(stableJson(e.template_versions)), 'template-snapshot.json',{mimeType:'application/json'});
  await pdf.attach(new TextEncoder().encode(stableJson({payload:e.payload,signature_data:e.signature_data,signers})), 'signed-evidence.json',{mimeType:'application/json'});
  for(let i=0;i<pages.length;i++) pages[i].drawText(`Page ${i+1} of ${pages.length}`,{x:260,y:30,size:9,font:fonts[0]});
  pdf.setTitle(title);pdf.setSubject(`Signed waiver ${e.id}; original evidence preserved`);pdf.setProducer('RentalWaivers canonical v1');
  if(e.signed_at)pdf.setCreationDate(new Date(e.signed_at));pdf.setModificationDate(new Date(reconstructedAt));
  return { bytes:await pdf.save(),pageCount:pages.length };
}
