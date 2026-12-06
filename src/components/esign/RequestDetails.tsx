import { Link } from 'react-router-dom';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Download, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DashboardLayout } from '@/components/DashboardLayout';
import { ESIGN_STATUS_LABEL, getEsignRequest, voidEsignRequest } from '@/lib/esign';
export function RequestDetails({ id }: { id: string }) {
  const client = useQueryClient();
  const { data, refetch, isFetching } = useQuery({ queryKey: ['esign','detail',id], queryFn: ()=>getEsignRequest(id), refetchInterval: 15000 });
  const [busy,setBusy] = useState(false), [error,setError] = useState<string|null>(null), [confirm,setConfirm] = useState(false);
  const row = data?.request;
  const voidRequest = async () => {
    setBusy(true);setError(null);
    try { await voidEsignRequest(id); await refetch(); void client.invalidateQueries({queryKey:['esign']}); }
    catch(e){setError(e instanceof Error?e.message:'Please try again.');}finally{setBusy(false);}
  };
  return <DashboardLayout><div className="mx-auto w-full max-w-4xl space-y-6">
    <Button asChild variant="ghost" className="gap-2"><Link to="/esignatures"><ArrowLeft className="h-4 w-4" />E-Signatures</Link></Button>
    <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h1 className="break-words font-heading text-2xl font-semibold">{row?.title || 'Waiver'}</h1><p className="mt-1 text-sm text-muted-foreground">{row ? ESIGN_STATUS_LABEL[row.status] : 'Loading…'}</p></div><Button variant="outline" size="icon" aria-label="Refresh waiver status" disabled={isFetching} onClick={()=>void refetch()}><RefreshCw className="h-4 w-4" /></Button></div>
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {row && <><section className="space-y-3 border-t pt-4"><h2 className="font-heading font-semibold">Recipients</h2>{row.esign_recipients.map(r=><div key={r.id} className="flex flex-wrap justify-between gap-2 border-b pb-3"><div className="min-w-0"><p className="break-words font-medium">{r.name}</p><p className="break-all text-sm text-muted-foreground">{r.email}</p></div><p className="text-sm capitalize">{r.status.replace('_',' ')}{r.signed_at && <span className="block text-xs text-muted-foreground">{new Date(r.signed_at).toLocaleString()}</span>}</p></div>)}</section>
    {row.status==='completed' && <section className="space-y-3 border-t pt-4"><h2 className="font-heading font-semibold">Signed PDF & completion certificate</h2>{data.final_url ? <Button asChild className="gap-2"><a href={data.final_url}><Download className="h-4 w-4" />Download signed PDF</a></Button> : <p className="text-sm text-muted-foreground">The signed PDF is being prepared. The download link will be emailed when it is ready.</p>}</section>}
    <section className="space-y-3 border-t pt-4"><h2 className="font-heading font-semibold">Email status</h2>{data.emails.length ? data.emails.map((email,i)=><p key={i} className="text-sm capitalize">{email.kind==='invitation'?'Signature invitation':email.kind+' notice'} · {email.status==='sent'?'Accepted by email service':email.status==='enqueued'?'Queued':email.status}</p>) : <p className="text-sm text-muted-foreground">Emails are being prepared.</p>}</section>
    {row.esign_events && <section className="space-y-3 border-t pt-4"><h2 className="font-heading font-semibold">Activity</h2>{[...row.esign_events].sort((a,b)=>a.created_at.localeCompare(b.created_at)).map((event,i)=><p key={i} className="text-sm"><span className="capitalize">{event.event_type.replace(/_/g,' ')}</span><span className="ml-2 text-xs text-muted-foreground">{new Date(event.created_at).toLocaleString()}</span></p>)}</section>}
    {['sent','partially_signed'].includes(row.status) && <section className="border-t pt-4">{confirm ? <div className="space-y-3"><p className="text-sm">Void this waiver? Signing links will stop working and the 5 held credits will be returned.</p><div className="flex gap-2"><Button variant="destructive" disabled={busy} onClick={()=>void voidRequest()}>Confirm void</Button><Button variant="outline" disabled={busy} onClick={()=>setConfirm(false)}>Cancel</Button></div></div> : <Button variant="outline" onClick={()=>setConfirm(true)}>Void waiver</Button>}</section>}</>}
  </div></DashboardLayout>;
}
