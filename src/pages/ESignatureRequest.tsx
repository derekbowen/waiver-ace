import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowLeft, ArrowUp, Check, FileUp, Loader2, Plus, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DashboardLayout } from "@/components/DashboardLayout";
import { BuyCreditsLink } from "@/components/BuyCreditsLink";
import { FieldEditor, RECIPIENT_COLORS } from "@/components/esign/FieldEditor";
import { PdfPageView } from "@/components/esign/PdfPageView";
import { RequestDetails } from "@/components/esign/RequestDetails";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  ESIGN_AUTOFILL_COST, ESIGN_DEFAULT_EXPIRY_DAYS, ESIGN_MAX_BYTES, ESIGN_MAX_RECIPIENTS, autoPlaceFields, canAffordEsign, seedFromTemplate, type EsignTemplate, fetchEsignState, fieldLabel, fieldProblems, getEsignRequest, getEsignDocument,
  pruneFields, recipientProblems, saveEsignDraft, sendEsignRequest, uploadEsignPdf, type EsignField, type EsignPage, type EsignRecipient,
} from "@/lib/esign";
import { openPdf, readSegments, type PDFDocumentProxy } from "@/lib/esign-pdf";

const STEPS = ["Upload document", "Add recipients", "Prepare document", "Review and send"];
const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Please try again.");

export default function ESignatureRequest() {
  const { id: routeId } = useParams();
  const isNew = !routeId || routeId === "new";
  const newId = useMemo(() => crypto.randomUUID(), []);   // one id per request: a retried upload or save reuses it
  const id = isNew ? newId : routeId ?? newId;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const step = Math.min(4, Math.max(1, Number(params.get("step")) || 1));

  const [title, setTitle] = useState("");
  const [order, setOrder] = useState<"parallel" | "sequential">("parallel");
  const [note, setNote] = useState("");
  const [expiry, setExpiry] = useState(ESIGN_DEFAULT_EXPIRY_DAYS);
  const [recipients, setRecipients] = useState<EsignRecipient[]>([]);
  const [fields, setFields] = useState<EsignField[]>([]);
  const [pages, setPages] = useState<EsignPage[]>([]);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState<"upload" | "save" | "send" | "auto" | null>(null);
  const [justSent, setJustSent] = useState(false);
  const location = useLocation();
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const hydrated = useRef(false);   // true once this screen holds the working copy, so a background reload never overwrites edits

  const { data: state } = useQuery({ queryKey: ["esign", "state"], queryFn: fetchEsignState });
  const saved = useQuery({ queryKey: ["esign", "request", id], queryFn: () => getEsignRequest(id), enabled: !isNew, retry: false, refetchOnWindowFocus: false, staleTime: Infinity });

  // Reopening a draft: restore what was saved and fetch its document through a fresh authenticated read.
  useEffect(() => {
    const found = saved.data;
    if (!found || hydrated.current) return;
    hydrated.current = true;
    const r = found.request;
    setTitle(r.title); setOrder(r.signing_order); setNote(r.message ?? ""); setExpiry(r.expires_in_days);
    // Started from a saved template: the layout is ready, only the people are missing.
    const template = (location.state as { template?: EsignTemplate } | null)?.template;
    if (template && r.esign_recipients.length === 0) {
      const seeded = seedFromTemplate(template);
      setRecipients(seeded.recipients); setFields(seeded.fields);
    } else {
      setRecipients([...r.esign_recipients].sort((a, b) => a.sign_order - b.sign_order).map(({ id: rid, name, email }) => ({ id: rid, name, email })));
      setFields((r.esign_fields ?? []).map((f) => ({ ...f, label: f.label ?? "" })));
    }
    setPages(r.pages ?? []);
    if (!found.document_available && !found.document_url) return;
    let active = true;
    void getEsignDocument(id).then(openPdf)
      .then((opened) => { if (active) setDoc(opened); })
      .catch(() => { if (active) setError("We couldn't open this draft's document. Upload it again to continue."); });
    return () => { active = false; };
  }, [saved.data]);
  // Leaving the screen forgets the loaded copy, so reopening the draft always shows what was last saved.
  useEffect(() => () => queryClient.removeQueries({ queryKey: ["esign", "request", id] }), [queryClient, id]);

  const goTo = (next: number) => { const p = new URLSearchParams(params); p.set("step", String(next)); setParams(p); window.scrollTo({ top: 0 }); };
  const draft = () => ({ title: title.trim() || "Untitled document", signing_order: order, message: note, expires_in_days: expiry, recipients, fields: pruneFields(fields, recipients, pages.length) });

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (file.size > ESIGN_MAX_BYTES) return setError("That PDF is larger than 25 MB.");
    setBusy("upload");
    try {
      const opened = await openPdf(await file.arrayBuffer());       // checks the real content before anything is sent
      const result = await uploadEsignPdf(id, file);
      hydrated.current = true;
      setDoc(opened); setPages(result.pages); setFileName(file.name);
      setFields((current) => pruneFields(current, recipients, result.pages.length));
      if (!title.trim()) setTitle(result.title);
      void queryClient.invalidateQueries({ queryKey: ["esign", "list"] });
      if (isNew) navigate(`/esignatures/${id}?step=1`, { replace: true });
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(null);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const save = async (then?: () => void) => {
    setBusy("save"); setError(null);
    try {
      await saveEsignDraft(id, draft());
      void queryClient.invalidateQueries({ queryKey: ["esign", "list"] });
      if (then) then(); else toast.success("Draft saved");
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(null);
    }
  };

  const peopleProblems = recipientProblems(recipients);
  const signProblems = fieldProblems(recipients, fields);
  const setRecipient = (rid: string, change: Partial<EsignRecipient>) => setRecipients((list) => list.map((r) => (r.id === rid ? { ...r, ...change } : r)));
  const swap = (i: number, j: number) => setRecipients((list) => { const next = [...list]; [next[i], next[j]] = [next[j], next[i]]; return next; });
  const cost = state?.cost ?? 5;
  const send = async () => {
    setBusy("send"); setError(null);
    try {
      await saveEsignDraft(id, draft());
      const result = await sendEsignRequest(id);
      toast.success(result.email_pending ? "Waiver sent; the invitation email is waiting for retry." : "Waiver sent for signature");
      setJustSent(true);
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["esign"] }), queryClient.invalidateQueries({queryKey:["wallet"]})]);
      await saved.refetch();
    } catch (e) { setError(message(e)); }
    finally { setBusy(null); }
  };

  // Reads the document's wording and blanks, then lets the server place every field. Charged only when fields were placed.
  const autoPlace = async () => {
    if (!doc) return;
    if (fields.length > 0 && !window.confirm("This replaces the fields you have already placed. Continue?")) return;
    setBusy("auto"); setError(null);
    try {
      await saveEsignDraft(id, draft());
      const result = await autoPlaceFields(id, await readSegments(doc));
      setFields(result.fields.map((f) => ({ ...f, label: f.label ?? "" })));
      toast.success(`${result.fields.length} field${result.fields.length === 1 ? "" : "s"} placed${result.credits_charged ? ` — ${result.credits_charged} credits used` : ""}. Check each one before sending.`);
      void queryClient.invalidateQueries({ queryKey: ["esign", "state"] }); void queryClient.invalidateQueries({ queryKey: ["wallet"] });
    } catch (e) { setError(message(e)); }
    finally { setBusy(null); }
  };

  if (!isNew && saved.isLoading && !hydrated.current) return <DashboardLayout><p className="text-sm text-muted-foreground">Loading draft…</p></DashboardLayout>;
  if (!isNew && saved.error && !hydrated.current) {
    return <DashboardLayout><div className="space-y-3"><p role="alert">{message(saved.error)}</p><Button asChild variant="outline"><Link to="/esignatures">Back to E-Signatures</Link></Button></div></DashboardLayout>;
  }
  if (saved.data && saved.data.request.status !== "draft") {
    return <RequestDetails id={id} askTemplate={justSent} />;
  }

  return (
    <DashboardLayout>
      <div className="mx-auto w-full max-w-6xl space-y-5 pb-24">
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="icon" className="h-10 w-10"><Link to="/esignatures" aria-label="Back to E-Signatures"><ArrowLeft className="h-4 w-4" /></Link></Button>
          <h1 className="min-w-0 truncate font-heading text-xl font-bold tracking-tight">{title.trim() || "New signature request"}</h1>
        </div>

        <ol className="grid grid-cols-4 gap-2" aria-label="Steps">
          {STEPS.map((label, i) => {
            const n = i + 1;
            const reachable = n === 1 || (!!doc && (n <= 2 || peopleProblems.length === 0));
            return (
              <li key={label}>
                <button type="button" disabled={!reachable || busy !== null} aria-current={step === n ? "step" : undefined} aria-label={`Step ${n}: ${label}`} onClick={() => goTo(n)}
                  className={cn("w-full rounded-md border-t-4 px-1 py-2 text-left text-xs font-medium sm:text-sm", step === n ? "border-foreground" : n < step ? "border-success text-muted-foreground" : "border-border text-muted-foreground")}>
                  <span className="block text-[10px] uppercase tracking-wide text-muted-foreground">Step {n}</span>
                  <span className="hidden sm:block">{label}</span>
                </button>
              </li>
            );
          })}
        </ol>
        <h2 className="font-heading text-lg font-semibold sm:hidden">{STEPS[step - 1]}</h2>
        <div className="z-30 flex items-center justify-between gap-2 border-y bg-background py-2 md:sticky md:top-0" data-testid="esign-actions">
          <Button type="button" variant="outline" className="min-h-11" disabled={step === 1 || busy !== null} onClick={() => goTo(step - 1)}>Back</Button>
          <div className="flex gap-2">
            {doc && <Button type="button" variant="ghost" className="min-h-11" disabled={busy !== null} onClick={() => void save()}>{busy === "save" ? "Saving…" : "Save draft"}</Button>}
            {step < 4 && (
              <Button type="button" className="min-h-11" disabled={busy !== null || !doc || (step === 2 && peopleProblems.length > 0)} onClick={() => void save(() => goTo(step + 1))}>
                Continue
              </Button>
            )}
          </div>
        </div>

        {error && <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive" role="alert">{error}</p>}

        {step === 1 && (
          <Card><CardContent className="space-y-4 p-5">
            <input ref={fileInput} type="file" accept="application/pdf,.pdf" className="sr-only" id="esign-file" onChange={(e) => void onFile(e.target.files?.[0])} />
            {doc ? (
              <div className="flex flex-wrap items-center gap-3 rounded-md border p-4">
                <Check className="h-5 w-5 text-success" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{fileName || title}</p>
                  <p className="text-sm text-muted-foreground">{pages.length} page{pages.length === 1 ? "" : "s"}</p>
                </div>
                <Button type="button" variant="outline" disabled={busy !== null} onClick={() => fileInput.current?.click()}>Replace document</Button>
              </div>
            ) : (
              <label htmlFor="esign-file" className={cn("flex min-h-44 cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed p-6 text-center", busy && "pointer-events-none opacity-60")}>
                {busy === "upload" ? <Loader2 className="h-8 w-8 animate-spin" /> : <FileUp className="h-8 w-8 text-muted-foreground" />}
                <span className="font-medium">{busy === "upload" ? "Checking your PDF…" : "Choose a PDF to send for signature"}</span>
                <span className="text-sm text-muted-foreground">PDF only, up to 25 MB. Uploading inside a signature request is included in the price.</span>
              </label>
            )}
            <div className="space-y-1">
              <Label htmlFor="esign-title">Document name</Label>
              <Input id="esign-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Equipment Rental Agreement" className="h-11" />
            </div>
          </CardContent></Card>
        )}

        {step === 2 && (
          <Card><CardContent className="space-y-4 p-5">
            <p className="text-sm text-muted-foreground">Up to {ESIGN_MAX_RECIPIENTS} people. Each gets their own private link by email and doesn't need an account.</p>
            {recipients.map((r, i) => (
              <fieldset key={r.id} className="grid gap-3 rounded-md border p-3 sm:grid-cols-[auto_1fr_1fr_auto] sm:items-end">
                <legend className="sr-only">Recipient {i + 1}</legend>
                <span className="flex h-11 items-center gap-2 text-sm font-semibold">
                  <span className="h-3 w-3 rounded-full" style={{ background: `hsl(${RECIPIENT_COLORS[i]})` }} aria-hidden /> {i + 1}
                </span>
                <div className="space-y-1">
                  <Label htmlFor={`name-${r.id}`}>Full name</Label>
                  <Input id={`name-${r.id}`} value={r.name} maxLength={120} autoComplete="off" className="h-11" onChange={(e) => setRecipient(r.id, { name: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`email-${r.id}`}>Email address</Label>
                  <Input id={`email-${r.id}`} type="email" inputMode="email" value={r.email} maxLength={254} autoComplete="off" className="h-11" onChange={(e) => setRecipient(r.id, { email: e.target.value })} />
                </div>
                <div className="flex gap-1">
                  {order === "sequential" && <>
                    <Button type="button" variant="outline" size="icon" className="h-11 w-11" disabled={i === 0} aria-label={`Move recipient ${i + 1} earlier`} onClick={() => swap(i, i - 1)}><ArrowUp className="h-4 w-4" /></Button>
                    <Button type="button" variant="outline" size="icon" className="h-11 w-11" disabled={i === recipients.length - 1} aria-label={`Move recipient ${i + 1} later`} onClick={() => swap(i, i + 1)}><ArrowDown className="h-4 w-4" /></Button>
                  </>}
                  <Button type="button" variant="outline" size="icon" className="h-11 w-11" aria-label={`Remove recipient ${i + 1}`} onClick={() => setRecipients((list) => list.filter((x) => x.id !== r.id))}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </fieldset>
            ))}
            {recipients.length < ESIGN_MAX_RECIPIENTS && (
              <Button type="button" variant="outline" className="min-h-11 gap-2" onClick={() => setRecipients((list) => [...list, { id: crypto.randomUUID(), name: "", email: "" }])}>
                <Plus className="h-4 w-4" /> Add recipient
              </Button>
            )}
            {recipients.length > 1 && (
              <div className="space-y-2" role="radiogroup" aria-label="Signing order">
                <p className="text-sm font-medium">Signing order</p>
                {([["parallel", "Everyone can sign at the same time"], ["sequential", "Sign one after another, in the order above"]] as const).map(([value, label]) => (
                  <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border px-3">
                    <input type="radio" name="esign-order" value={value} checked={order === value} onChange={() => setOrder(value)} className="h-4 w-4" />
                    <span className="text-sm">{label}</span>
                  </label>
                ))}
              </div>
            )}
            {recipients.length > 0 && peopleProblems.length > 0 && <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">{peopleProblems.map((p) => <li key={p}>{p}</li>)}</ul>}
          </CardContent></Card>
        )}

        {step === 3 && doc && (
          <div className="space-y-3">
            {signProblems.length > 0 && <ul className="list-disc space-y-1 rounded-md border bg-card p-3 pl-8 text-sm" data-testid="esign-missing">{signProblems.map((p) => <li key={p}>{p}</li>)}</ul>}
            <div className="flex flex-wrap items-center gap-3 rounded-md border bg-card p-3" data-testid="esign-auto">
              <div className="min-w-0 flex-1 basis-64">
                <p className="text-sm font-semibold">Let us place the fields for you</p>
                <p className="text-sm text-muted-foreground">We read the document and add every signature, initials, date, checkbox and blank a signer fills in. {ESIGN_AUTOFILL_COST} credits, charged only if fields are placed. Always check the result.</p>
              </div>
              <Button type="button" className="min-h-11 gap-2" disabled={busy !== null || recipients.length === 0 || (!!state && state.credits < ESIGN_AUTOFILL_COST)} onClick={() => void autoPlace()}>
                {busy === "auto" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {busy === "auto" ? "Placing fields…" : `Auto-place all fields — ${ESIGN_AUTOFILL_COST} credits`}
              </Button>
              {state && state.credits < ESIGN_AUTOFILL_COST && <p className="basis-full text-sm text-muted-foreground">You have {state.credits} credits. <BuyCreditsLink /></p>}
            </div>
            <FieldEditor doc={doc} pages={pages} recipients={recipients} fields={fields} onChange={setFields} />
          </div>
        )}

        {step === 4 && doc && (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="space-y-4">
              {pages.map((page, i) => (
                <PdfPageView key={i} doc={doc} pageNumber={i + 1} page={page}>
                  {fields.filter((f) => f.page === i + 1).map((f) => {
                    const color = RECIPIENT_COLORS[Math.max(0, recipients.findIndex((r) => r.id === f.recipient_id))];
                    return <div key={f.id} className="absolute flex items-center overflow-hidden rounded-sm border-2 text-[10px] font-semibold leading-none sm:text-xs"
                      style={{ left: `${f.x * 100}%`, top: `${f.y * 100}%`, width: `${f.w * 100}%`, height: `${f.h * 100}%`, borderColor: `hsl(${color})`, background: `hsl(${color} / 0.16)`, borderStyle: f.required ? "solid" : "dashed" }}>
                      {f.type !== "checkbox" && <span className="px-1">{f.label || fieldLabel(f.type)}</span>}
                    </div>;
                  })}
                </PdfPageView>
              ))}
            </div>
            <Card className="lg:sticky lg:top-4 lg:self-start"><CardContent className="space-y-4 p-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Recipients · {order === "sequential" ? "sign in order" : "sign in any order"}</p>
                <ol className="mt-2 space-y-2">
                  {recipients.map((r, i) => {
                    const mine = fields.filter((f) => f.recipient_id === r.id);
                    return (
                      <li key={r.id} className="flex gap-2 text-sm">
                        <span className="mt-1.5 h-3 w-3 shrink-0 rounded-full" style={{ background: `hsl(${RECIPIENT_COLORS[i]})` }} aria-hidden />
                        <span className="min-w-0"><span className="block truncate font-medium">{r.name}</span><span className="block truncate text-muted-foreground">{r.email}</span>
                          <span className="text-xs text-muted-foreground">{mine.filter((f) => f.required).length} required · {mine.filter((f) => !f.required).length} optional field(s)</span></span>
                      </li>
                    );
                  })}
                </ol>
              </div>
              <div className="space-y-1">
                <Label htmlFor="esign-note">Message to recipients (optional)</Label>
                <Textarea id="esign-note" value={note} maxLength={2000} rows={3} onChange={(e) => setNote(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Link expires after</Label>
                <Select value={String(expiry)} onValueChange={(v) => setExpiry(Number(v))}>
                  <SelectTrigger aria-label="Link expires after" className="h-11"><SelectValue /></SelectTrigger>
                  <SelectContent>{[...new Set([7, 14, 30, 60, 90, expiry])].sort((x, y) => x - y).map((d) => <SelectItem key={d} value={String(d)}>{d} days</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="rounded-md bg-muted p-3 text-sm">
                {state?.unlimited ? <>
                  <p className="font-semibold">Included in your unlimited year</p>
                  <p className="text-muted-foreground">Sending uses no credits. Reminders, downloads and the completion certificate are free.</p>
                </> : <>
                  <p className="font-semibold">{cost} credits when everyone has signed</p>
                  <p className="text-muted-foreground">Held when you send and returned if the request is declined, voided or expires. Reminders, downloads and the completion certificate are free.</p>
                  {state && <p className="mt-1 text-muted-foreground">You have {state.credits} credits.{!canAffordEsign(state) && <> <BuyCreditsLink /></>}</p>}
                </>}
              </div>
              {signProblems.length > 0 && <ul className="list-disc space-y-1 pl-5 text-sm text-destructive">{signProblems.map((p) => <li key={p}>{p}</li>)}</ul>}
              <Button type="button" className="min-h-12 w-full" disabled={!state?.sending || signProblems.length > 0 || peopleProblems.length > 0 || !canAffordEsign(state) || busy !== null} onClick={() => void send()}>
                {busy === "send" ? "Sending…" : `Send for Signature — ${cost} Credits`}
              </Button>
              {state && !state.sending && <p className="text-xs text-muted-foreground" data-testid="esign-sending-off">Sending isn't switched on yet — the signing page and email delivery are still being tested. Your draft is saved and ready for when it is.</p>}
            </CardContent></Card>
          </div>
        )}

      </div>
    </DashboardLayout>
  );
}
