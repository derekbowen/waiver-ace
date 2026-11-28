import { sha256 } from './canonical-pdf.ts';

export async function preserveOriginalDocument(client: any, envelope: any, storageKey: string) {
  const { data: file, error } = await client.storage.from('waiver-pdfs').download(storageKey);
  if (error || !file) throw new Error('Original document unavailable; preservation cannot be verified');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const hash = await sha256(bytes);
  const { error: insertError } = await client.from('waiver_original_documents').upsert({
    envelope_id: envelope.id, org_id: envelope.org_id, storage_key: storageKey,
    observed_sha256: hash, recorded_sha256: storageKey === envelope.pdf_storage_key ? envelope.pdf_hash : null,
    file_size: bytes.length,
  }, { onConflict: 'envelope_id,storage_key', ignoreDuplicates: true });
  if (insertError) throw insertError;
  const { data: manifest, error: readError } = await client.from('waiver_original_documents').select('*')
    .eq('envelope_id', envelope.id).eq('storage_key', storageKey).single();
  if (readError || manifest.observed_sha256 !== hash) throw new Error('Original document fingerprint changed');
  return manifest;
}