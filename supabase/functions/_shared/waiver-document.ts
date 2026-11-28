import { buildCanonicalPdf, evidenceHash, sha256 } from './canonical-pdf.ts';
import { preserveOriginalDocument } from './original-document.ts';
export async function ensureWaiverDocument(client:any, envelope:any, reason='completion') {
  const {data:signers,error:signerError}=await client.from('group_signatures').select('id,signer_name,signer_email,signed_at,initials,signature_data,ip_address,user_agent').eq('envelope_id',envelope.id).order('signed_at').order('id');
  if(signerError)throw signerError;
  if(!envelope.signed_at && !signers?.length)throw new Error('No signed evidence');
  const fingerprint=await evidenceHash(envelope,signers || []);
  const {data:version,error:versionError}=await client.from('waiver_document_versions').select('storage_key,pdf_hash').eq('envelope_id',envelope.id).eq('evidence_hash',fingerprint).maybeSingle();
  if(versionError)throw versionError;
  if(version){const {data,error}=await client.storage.from('waiver-pdfs').download(version.storage_key);if(error || !data)throw new Error('Finalized version missing: manual recovery required');if(await sha256(new Uint8Array(await data.arrayBuffer()))!==version.pdf_hash)throw new Error('Finalized version hash mismatch');return version.storage_key;}
  // Preserve historical originals; completion does not silently rebuild an existing individual file.
  if(reason==='completion' && !envelope.is_group_waiver && envelope.pdf_storage_key) {
    const {data,error}=await client.storage.from('waiver-pdfs').download(envelope.pdf_storage_key);
    if(!error && data)return envelope.pdf_storage_key;
  }
  const {data:org,error:orgErr}=await client.from('organizations').select('name').eq('id',envelope.org_id).single();
  const {data:template,error:templateErr}=await client.from('templates').select('name').eq('id',envelope.template_versions.template_id).single();
  if(orgErr || templateErr)throw orgErr || templateErr;
  const {bytes,pageCount}=await buildCanonicalPdf(envelope,signers || [],org.name,template.name,new Date().toISOString());
  if(envelope.pdf_storage_key) {
    const {data:original}=await client.storage.from('waiver-pdfs').download(envelope.pdf_storage_key);
    if(original)await preserveOriginalDocument(client,envelope,envelope.pdf_storage_key);
    // Missing originals remain explicitly recorded by previous_storage_key, never fabricated.
  }
  const key=`waivers/${envelope.org_id}/${envelope.id}/versions/${fingerprint}.pdf`;
  const {error:uploadError}=await client.storage.from('waiver-pdfs').upload(key,bytes,{contentType:'application/pdf',upsert:false});
  // Concurrent writer wins immutable key; read and hash exactly the winning bytes.
  let stored=bytes;
  if(uploadError){const {data,error}=await client.storage.from('waiver-pdfs').download(key);if(error || !data)throw uploadError;stored=new Uint8Array(await data.arrayBuffer());}
  const {error:finalError}=await client.rpc('finalize_waiver_document',{p_envelope_id:envelope.id,p_evidence_hash:fingerprint,p_storage_key:key,p_pdf_hash:await sha256(stored),p_file_size:stored.length,p_page_count:pageCount,p_expected_updated_at:envelope.updated_at,p_reason:reason});
  if(finalError)throw finalError;
  return key;
}
