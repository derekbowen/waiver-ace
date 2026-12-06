import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, Download, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SignatureCanvas } from '@/components/SignatureCanvas';
import { PdfPageView } from '@/components/esign/PdfPageView';
import { ESIGN_CONSENT, getRecipientWaiver, signRecipientWaiver, declineRecipientWaiver, fieldLabel, type RecipientWaiver } from '@/lib/esign';
import { openPdf, type PDFDocumentProxy } from '@/lib/esign-pdf';

const problem = (e: unknown) => e instanceof Error ? e.message : 'Please try again.';
export default function ESignatureSigning() {
  const { token } = useParams();
  const [waiver, setWaiver] = useState<RecipientWaiver | null>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [modes, setModes] = useState<Record<string, 'typed' | 'drawn'>>({});
  const [reviewed, setReviewed] = useState(false);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const oldTitle = document.title;
    document.title = 'Private waiver signature | RentalWaivers';
    const restore: (() => void)[] = [];
    for (const [name, content] of [['robots', 'noindex,nofollow,noarchive'], ['referrer', 'no-referrer']]) {
      let meta = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
      const existing = meta;
      const old = meta?.content;
      if (!meta) { meta = document.createElement('meta'); meta.name = name; document.head.appendChild(meta); }
      const tag = meta; tag.content = content;
      restore.push(() => { if (existing) tag.content = old ?? ''; else tag.remove(); });
    }
    return () => { document.title = oldTitle; restore.forEach(fn => fn()); };
  }, []);
  useEffect(() => {
    if (!token) return;
    let active = true;
    void getRecipientWaiver(token).then(async data => {
      if (!active) return; setWaiver(data);
      if (data.document_url) {
        const response = await fetch(data.document_url);
        if (!response.ok) throw new Error('Unable to open the waiver. Refresh to try again.');
        const pdf = await openPdf(await response.arrayBuffer());
        if (active) setDoc(pdf);
      }
    }).catch(e => { if (active) setError(problem(e)); });
    return () => { active = false; };
  }, [token]);
  useEffect(() => {
    if (!doc || !end.current) return;
    const observer = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) setReviewed(true); }, { threshold: 1 });
    observer.observe(end.current); return () => observer.disconnect();
  }, [doc]);
  useEffect(() => {
    if (!token || waiver?.outcome !== 'completed' || waiver.final_url) return;
    let tries = 0;
    const timer = window.setInterval(() => {
      if (++tries > 12) { clearInterval(timer); return; }
      void getRecipientWaiver(token).then(setWaiver).catch(() => undefined);
    }, 5000);
    return () => clearInterval(timer);
  }, [token, waiver?.outcome, waiver?.final_url]);
  const set = (id: string, value: unknown) => setValues(old => ({ ...old, [id]: value }));
  const fields = [...(waiver?.fields ?? [])].sort((a,b) => a.page - b.page || a.y - b.y);
  const missing = fields.some(f => f.required && f.type !== 'date_signed' && (f.type === 'checkbox' ? values[f.id] !== true : f.type === 'signature' || f.type === 'initials' ? !(values[f.id] as { text?: string; data?: string } | undefined)?.text?.trim() && !(values[f.id] as { data?: string } | undefined)?.data : !String(values[f.id] ?? '').trim()));
  const submit = async () => {
    if (!token || !reviewed || !consent || missing) return;
    setBusy(true); setError(null);
    try { await signRecipientWaiver(token, values); setWaiver(await getRecipientWaiver(token)); }
    catch (e) { setError(problem(e)); } finally { setBusy(false); }
  };
  const decline = async () => {
    if (!token) return; setBusy(true); setError(null);
    try { await declineRecipientWaiver(token, reason); setWaiver(await getRecipientWaiver(token)); }
    catch (e) { setError(problem(e)); } finally { setBusy(false); }
  };
  const terminal = waiver && waiver.outcome !== 'ready';
  return <main className="mx-auto w-full max-w-4xl space-y-5 px-4 py-6 pb-16">
    <header className="border-b pb-4"><p className="text-sm font-semibold">RentalWaivers{waiver?.org_name ? ` · ${waiver.org_name}` : ''}</p><h1 className="mt-2 break-words font-heading text-2xl font-semibold">{waiver?.title || 'Waiver signature'}</h1></header>
    {error && <p role="alert" className="rounded-md border border-destructive p-3 text-sm text-destructive">{error}</p>}
    {!waiver && !error && <div role="status" className="flex items-center gap-2"><Loader2 className="h-5 w-5 animate-spin" />Opening your waiver…</div>}
    {terminal && <section className="space-y-4 py-6">
      {['signed','completed'].includes(waiver.outcome) ? <><CheckCircle2 className="h-10 w-10 text-success" /><h2 className="font-heading text-xl">Your signature has been recorded</h2><p>{waiver.outcome === 'signed' ? 'The remaining recipients still need to sign. Everyone will receive a signed PDF link when the waiver is complete.' : waiver.final_url ? 'Everyone has signed. A private PDF download link is also being emailed to you and the rental operator.' : 'Everyone has signed. Your signed PDF is being prepared; the download link will be emailed when it is ready.'}</p>{waiver.final_url && <Button asChild className="min-h-11 gap-2"><a href={waiver.final_url}><Download className="h-4 w-4" />Download signed PDF</a></Button>}</> : <h2 className="font-heading text-xl">{waiver.outcome === 'waiting' ? 'Waiting for the previous recipient to sign' : waiver.outcome === 'declined' ? 'This waiver was declined' : waiver.outcome === 'expired' ? 'This signing link has expired' : waiver.outcome === 'voided' ? 'The rental operator voided this waiver' : 'This signing link is unavailable'}</h2>}
    </section>}
    {waiver?.outcome === 'ready' && <>
      <section className="space-y-2"><p className="text-sm">Signing as <strong>{waiver.recipient?.name}</strong></p>{waiver.message && <p className="whitespace-pre-wrap break-words text-sm">{waiver.message}</p>}{waiver.expires_at && <p className="text-xs text-muted-foreground">Expires {new Date(waiver.expires_at).toLocaleDateString()}</p>}</section>
      {doc ? <section className="space-y-4" aria-label="Complete waiver document">{waiver.pages.map((page,i) => <PdfPageView key={i} doc={doc} pageNumber={i+1} page={page}>{fields.filter(f=>f.page===i+1).map(f=><div key={f.id} className="absolute overflow-hidden border border-brand bg-brand-soft/70 text-xs text-foreground" style={{ left:`${f.x*100}%`, top:`${f.y*100}%`, width:`${f.w*100}%`, height:`${f.h*100}%` }}><span className="px-1">{f.label || fieldLabel(f.type)}</span></div>)}</PdfPageView>)}<div ref={end} className="h-1" aria-hidden="true" /></section> : <p role="status">Loading PDF…</p>}
      <form className="space-y-5 border-t pt-6" onSubmit={e=>{e.preventDefault();void submit();}}>
        <h2 className="font-heading text-xl font-semibold">Your signature and details</h2>
        <fieldset disabled={!reviewed || busy} className="space-y-5">
          {fields.map(f => <div key={f.id} className="space-y-2">
            <Label htmlFor={`field-${f.id}`}>{f.label || fieldLabel(f.type)}{f.required ? ' *' : ' (optional)'} <span className="text-xs text-muted-foreground">· Page {f.page}</span></Label>
            {f.type === 'signature' || f.type === 'initials' ? <>
              <div className="flex gap-1" aria-label={`${fieldLabel(f.type)} method`}>{(['typed','drawn'] as const).map(mode=><Button key={mode} type="button" variant={(modes[f.id] ?? 'typed')===mode ? 'default' : 'outline'} size="sm" aria-pressed={(modes[f.id] ?? 'typed')===mode} onClick={()=>{setModes(old=>({...old,[f.id]:mode}));set(f.id,null);}}>{mode==='typed' ? 'Type' : 'Draw'}</Button>)}</div>
              {(modes[f.id] ?? 'typed')==='drawn' ? <SignatureCanvas onSignature={data=>set(f.id,data?{kind:'drawn',data}:null)} /> : <Input id={`field-${f.id}`} className="h-12" maxLength={120} autoComplete="off" value={(values[f.id] as {text?:string}|undefined)?.text ?? ''} onChange={e=>set(f.id,{kind:'typed',text:e.target.value})} />}
            </> : f.type==='date_signed' ? <p className="text-sm text-muted-foreground">Recorded automatically when you sign (UTC).</p> : f.type==='checkbox' ? <input id={`field-${f.id}`} type="checkbox" className="h-5 w-5 accent-primary" checked={values[f.id]===true} onChange={e=>set(f.id,e.target.checked)} /> : <Input id={`field-${f.id}`} className="h-11" maxLength={2000} value={String(values[f.id] ?? '')} onChange={e=>set(f.id,e.target.value)} />}
          </div>)}
          <label className="flex items-start gap-3 border-t pt-4"><input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-primary" checked={consent} onChange={e=>setConsent(e.target.checked)} /><span className="text-sm">{ESIGN_CONSENT}</span></label>
        </fieldset>
        <Button type="submit" className="min-h-12 w-full sm:w-auto" disabled={!reviewed || !consent || missing || busy}>{busy ? 'Recording signature…' : 'Agree and sign waiver'}</Button>
      </form>
      {!declining ? <Button variant="ghost" disabled={busy} onClick={()=>setDeclining(true)}>Decline to sign</Button> : <section className="space-y-3 border-t pt-4"><Label htmlFor="decline-reason">Reason (optional)</Label><Input id="decline-reason" value={reason} maxLength={500} onChange={e=>setReason(e.target.value)} /><div className="flex gap-2"><Button variant="destructive" disabled={busy} onClick={()=>void decline()}>Confirm decline</Button><Button variant="outline" disabled={busy} onClick={()=>setDeclining(false)}>Cancel</Button></div></section>}
    </>}
  </main>;
}
