import { Link } from 'react-router-dom';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, Copy, Download, Mail, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DashboardLayout } from '@/components/DashboardLayout';
import { ESIGN_STATUS_LABEL, REMINDER_OUTCOME, getEsignRequest, getSigningLinks, remindRecipient, saveEsignTemplate, voidEsignRequest } from '@/lib/esign';

const EMAIL_LABEL: Record<string, string> = { invitation: 'Signature invitation', reminder: 'Reminder' };
const message = (e: unknown) => (e instanceof Error ? e.message : 'Please try again.');

/** A sent request: who has signed, each waiting person's private link (to copy or email again), downloads and voiding. */
export function RequestDetails({ id, askTemplate = false }: { id: string; askTemplate?: boolean }) {
  const client = useQueryClient();
  const { data, refetch, isFetching } = useQuery({ queryKey: ['esign','detail',id], queryFn: ()=>getEsignRequest(id), refetchInterval: 15000 });
  const row = data?.request;
  const open = !!row && ['sent','partially_signed'].includes(row.status);
  const links = useQuery({ queryKey: ['esign','links',id, row?.status], queryFn: ()=>getSigningLinks(id), enabled: open, refetchInterval: 30000 });
  const [busy,setBusy] = useState<string|null>(null), [error,setError] = useState<string|null>(null), [confirm,setConfirm] = useState(false);
  const [copied,setCopied] = useState<string|null>(null);
  const [template,setTemplate] = useState<'ask'|'naming'|'saved'|'hidden'>(askTemplate ? 'ask' : 'hidden');
  const [templateName,setTemplateName] = useState('');

  const voidRequest = async () => {
    setBusy('void');setError(null);
    try { await voidEsignRequest(id); await refetch(); void client.invalidateQueries({queryKey:['esign']}); void client.invalidateQueries({queryKey:['wallet']}); }
    catch(e){setError(message(e));}finally{setBusy(null);}
  };
  const copy = async (recipientId: string, url: string) => {
    try { await navigator.clipboard.writeText(url); setCopied(recipientId); toast.success('Signing link copied — paste it into a text or email'); }
    catch { toast.error('Select the link and copy it by hand'); }
  };
  const resend = async (recipientId: string) => {
    setBusy(recipientId);setError(null);
    try {
      const result = await remindRecipient(id, recipientId);
      const outcome = result.results[0]?.outcome ?? 'failed';
      if (outcome === 'sent') toast.success(REMINDER_OUTCOME.sent); else toast.message(REMINDER_OUTCOME[outcome] ?? REMINDER_OUTCOME.failed);
      await refetch();
    } catch(e){ toast.error(message(e)); } finally { setBusy(null); }
  };
  const saveTemplate = async () => {
    setBusy('template');setError(null);
    try { await saveEsignTemplate(id, templateName.trim() || row?.title || ''); setTemplate('saved'); void client.invalidateQueries({queryKey:['esign','templates']}); }
    catch(e){ setError(message(e)); } finally { setBusy(null); }
  };

  return <DashboardLayout><div className="mx-auto w-full max-w-4xl space-y-6">
    <Button asChild variant="ghost" className="gap-2"><Link to="/esignatures"><ArrowLeft className="h-4 w-4" />E-Signatures</Link></Button>
    <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h1 className="break-words font-heading text-2xl font-semibold">{row?.title || 'Waiver'}</h1><p className="mt-1 text-sm text-muted-foreground">{row ? ESIGN_STATUS_LABEL[row.status] : 'Loading…'}</p></div><Button variant="outline" size="icon" aria-label="Refresh waiver status" disabled={isFetching} onClick={()=>void refetch()}><RefreshCw className="h-4 w-4" /></Button></div>
    {error && <p role="alert" className="text-destructive">{error}</p>}

    {row && template !== 'hidden' && <section className="space-y-3 rounded-md border bg-card p-4" data-testid="esign-template-prompt">
      {template === 'saved' ? <p className="flex items-center gap-2 text-sm font-medium"><Check className="h-4 w-4 text-success" />Saved as a template. Next time, pick it under Templates and just add the people.</p> : <>
        <div><h2 className="font-heading font-semibold">Save this as a template?</h2><p className="text-sm text-muted-foreground">Keeps this PDF and where every field goes, so next time you only add the people. Free.</p></div>
        {template === 'naming' && <div className="space-y-1"><label htmlFor="esign-template-name" className="text-sm font-medium">Template name</label><Input id="esign-template-name" className="h-11" maxLength={200} value={templateName} placeholder={row.title} onChange={e=>setTemplateName(e.target.value)} /></div>}
        <div className="flex flex-wrap gap-2">
          {template === 'ask' ? <Button className="min-h-11" onClick={()=>{setTemplateName(row.title);setTemplate('naming');}}>Yes, save as template</Button>
            : <Button className="min-h-11" disabled={busy==='template'} onClick={()=>void saveTemplate()}>{busy==='template'?'Saving…':'Save template'}</Button>}
          <Button variant="outline" className="min-h-11" disabled={busy==='template'} onClick={()=>setTemplate('hidden')}>No thanks</Button>
        </div></>}
    </section>}

    {row && <><section className="space-y-3 border-t pt-4"><h2 className="font-heading font-semibold">Recipients</h2>
      {open && <p className="text-sm text-muted-foreground">Email not arriving? Send it again, or copy the person's private link and pass it on yourself by text or email. Anyone with the link can sign as that person, so send it only to them.</p>}
      {row.esign_recipients.map(r=>{
        const link = links.data?.recipients.find(l=>l.id===r.id)?.signing_url ?? null;
        return <div key={r.id} className="space-y-2 border-b pb-3" data-testid={`esign-recipient-${r.id}`}>
          <div className="flex flex-wrap justify-between gap-2"><div className="min-w-0"><p className="break-words font-medium">{r.name}</p><p className="break-all text-sm text-muted-foreground">{r.email}</p></div><p className="text-sm capitalize">{r.status.replace('_',' ')}{r.signed_at && <span className="block text-xs text-muted-foreground">{new Date(r.signed_at).toLocaleString()}</span>}</p></div>
          {open && link && <div className="flex flex-col gap-2 sm:flex-row">
            <Input readOnly value={link} aria-label={`Signing link for ${r.name}`} className="h-11 min-w-0 flex-1 text-xs" onFocus={e=>e.currentTarget.select()} />
            <Button type="button" variant="outline" className="min-h-11 gap-2" onClick={()=>void copy(r.id, link)}>{copied===r.id?<Check className="h-4 w-4" />:<Copy className="h-4 w-4" />}{copied===r.id?'Copied':'Copy link'}</Button>
            <Button type="button" variant="outline" className="min-h-11 gap-2" disabled={busy!==null} onClick={()=>void resend(r.id)}><Mail className="h-4 w-4" />{busy===r.id?'Sending…':'Resend email'}</Button>
          </div>}
          {open && !link && r.status==='pending' && <p className="text-xs text-muted-foreground">Gets their link once the person before them has signed.</p>}
        </div>;})}
    </section>
    {row.status==='completed' && <section className="space-y-3 border-t pt-4"><h2 className="font-heading font-semibold">Signed PDF & completion certificate</h2>{data.final_url ? <Button asChild className="gap-2"><a href={data.final_url}><Download className="h-4 w-4" />Download signed PDF</a></Button> : <p className="text-sm text-muted-foreground">The signed PDF is being prepared. The download link will be emailed when it is ready.</p>}</section>}
    <section className="space-y-3 border-t pt-4"><h2 className="font-heading font-semibold">Email status</h2>{data.emails.length ? data.emails.map((email,i)=><p key={i} className="text-sm"><span className="capitalize">{EMAIL_LABEL[email.kind] ?? `${email.kind} notice`}</span> · {email.status==='sent'?'Accepted by email service':email.status==='enqueued'?'Queued':email.status==='suppressed'?'Blocked — this address has opted out or bounced':<span className="capitalize">{email.status}</span>}</p>) : <p className="text-sm text-muted-foreground">Emails are being prepared.</p>}</section>
    {row.esign_events && <section className="space-y-3 border-t pt-4"><h2 className="font-heading font-semibold">Activity</h2>{[...row.esign_events].sort((a,b)=>a.created_at.localeCompare(b.created_at)).map((event,i)=><p key={i} className="text-sm"><span className="capitalize">{event.event_type.replace(/_/g,' ')}</span><span className="ml-2 text-xs text-muted-foreground">{new Date(event.created_at).toLocaleString()}</span></p>)}</section>}
    {template === 'hidden' && <section className="border-t pt-4"><Button variant="outline" onClick={()=>{setTemplateName(row.title);setTemplate('naming');}}>Save as template</Button></section>}
    {open && <section className="border-t pt-4">{confirm ? <div className="space-y-3"><p className="text-sm">Void this waiver? Signing links will stop working and the 5 held credits will be returned.</p><div className="flex gap-2"><Button variant="destructive" disabled={busy!==null} onClick={()=>void voidRequest()}>Confirm void</Button><Button variant="outline" disabled={busy!==null} onClick={()=>setConfirm(false)}>Cancel</Button></div></div> : <Button variant="outline" onClick={()=>setConfirm(true)}>Void waiver</Button>}</section>}</>}
  </div></DashboardLayout>;
}
