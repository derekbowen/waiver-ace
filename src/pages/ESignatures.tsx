import { useMemo } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileSignature, LayoutTemplate, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DashboardLayout } from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { ESIGN_COST, ESIGN_STATUSES, ESIGN_STATUS_LABEL, EsignError, deleteEsignDraft, deleteEsignTemplate, listEsignRequests, listEsignTemplates, startFromEsignTemplate, type EsignRequestSummary, type EsignStatus } from "@/lib/esign";

const BADGE: Record<EsignStatus, string> = {
  draft: "bg-muted text-muted-foreground", sent: "bg-warning/15 text-warning", partially_signed: "bg-primary/10 text-primary",
  completed: "bg-success/15 text-success", declined: "bg-destructive/10 text-destructive", expired: "bg-destructive/10 text-destructive",
  voided: "bg-muted text-muted-foreground",
};
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "—");

function progress(request: EsignRequestSummary): string {
  const total = request.esign_recipients.length;
  const signed = request.esign_recipients.filter((r) => r.status === "signed").length;
  if (request.status === "draft") return total ? `${total} recipient${total === 1 ? "" : "s"}` : "No recipients yet";
  return `${signed} of ${total} signed`;
}

export default function ESignatures() {
  const [params, setParams] = useSearchParams();
  const status = params.get("status") ?? "all";
  const q = params.get("q") ?? "";
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ["esign", "list"], queryFn: listEsignRequests, retry: false });
  const remove = useMutation({
    mutationFn: deleteEsignDraft,
    onSuccess: () => { toast.success("Draft deleted"); void queryClient.invalidateQueries({ queryKey: ["esign"] }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't delete that draft."),
  });

  const navigate = useNavigate();
  const templates = useQuery({ queryKey: ["esign", "templates"], queryFn: listEsignTemplates, enabled: !!data, retry: false });
  const startTemplate = useMutation({
    mutationFn: async (templateId: string) => startFromEsignTemplate(templateId, crypto.randomUUID()),
    onSuccess: (made) => { void queryClient.invalidateQueries({ queryKey: ["esign", "list"] }); navigate(`/esignatures/${made.request_id}?step=2`, { state: { template: made.template } }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't start from that template."),
  });
  const removeTemplate = useMutation({
    mutationFn: deleteEsignTemplate,
    onSuccess: () => { toast.success("Template deleted"); void queryClient.invalidateQueries({ queryKey: ["esign", "templates"] }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't delete that template."),
  });

  const requests = data?.requests ?? [];
  const count = (s: EsignStatus) => requests.filter((r) => r.status === s).length;
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return requests.filter((r) => (status === "all" || r.status === status) && (!needle || r.title.toLowerCase().includes(needle)
      || r.esign_recipients.some((p) => p.name.toLowerCase().includes(needle) || p.email.toLowerCase().includes(needle))));
  }, [requests, status, q]);
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value && value !== "all") next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
  };

  const off = error instanceof EsignError && error.code === "disabled";

  return (
    <DashboardLayout>
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-heading text-2xl font-bold tracking-tight">E-Signatures</h1>
            <p className="text-sm text-muted-foreground">Send a PDF to up to 3 people to sign. {ESIGN_COST} credits per completed request — no monthly subscription.</p>
          </div>
          {data && (
            <div className="flex items-center gap-3">
              <span className="rounded-full border px-3 py-1.5 text-sm font-semibold" data-testid="esign-credits">{data.credits} credits</span>
              <Button asChild className="min-h-11 gap-2"><Link to="/esignatures/new"><Plus className="h-4 w-4" /> New Signature Request</Link></Button>
            </div>
          )}
        </div>

        {isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
        {off && (
          <Card><CardContent className="space-y-2 p-6">
            <p className="font-heading text-lg font-semibold">E-Signatures isn't switched on for your account yet</p>
            <p className="text-sm text-muted-foreground">It is being rolled out account by account while testing finishes. Your waivers are not affected.</p>
          </CardContent></Card>
        )}
        {error && !off && <p className="text-sm text-destructive" role="alert">{error instanceof Error ? error.message : "Something went wrong."}</p>}

        {data && (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {([["Total documents", requests.length], ["Completed", count("completed")], ["Awaiting signatures", count("sent") + count("partially_signed")], ["Drafts", count("draft")]] as [string, number][]).map(([label, value]) => (
                <Card key={label}><CardContent className="p-4">
                  <p className="text-xs text-muted-foreground">{label}</p>
                  <p className="font-heading text-2xl font-bold">{value}</p>
                </CardContent></Card>
              ))}
            </div>

            {(templates.data?.templates.length ?? 0) > 0 && (
              <section className="space-y-2" aria-label="Templates">
                <h2 className="flex items-center gap-2 font-heading text-lg font-semibold"><LayoutTemplate className="h-4 w-4" /> Templates</h2>
                <ul className="divide-y rounded-lg border bg-card">
                  {templates.data!.templates.map((t) => (
                    <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
                      <div className="min-w-0 flex-1 basis-56">
                        <p className="truncate font-medium">{t.name}{t.builtin && <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs font-normal text-muted-foreground">Ready-made</span>}</p>
                        <p className="text-xs text-muted-foreground">{t.page_count} page{t.page_count === 1 ? "" : "s"} · {t.signers} signer{t.signers === 1 ? "" : "s"} · {t.field_count} fields ready</p>
                      </div>
                      <Button className="min-h-10" disabled={startTemplate.isLoading} onClick={() => startTemplate.mutate(t.id)}>Use template</Button>
                      {!t.builtin && <Button variant="ghost" size="icon" className="h-10 w-10" aria-label={`Delete template ${t.name}`} disabled={removeTemplate.isLoading}
                        onClick={() => { if (window.confirm(`Delete the template "${t.name}"? Requests already sent are not affected.`)) removeTemplate.mutate(t.id); }}>
                        <Trash2 className="h-4 w-4" />
                      </Button>}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <div className="space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={q} onChange={(e) => set("q", e.target.value)} placeholder="Search by document or recipient" aria-label="Search by document or recipient" className="h-11 pl-9" />
              </div>
              <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Filter by status">
                {[{ value: "all", label: "All" }, ...ESIGN_STATUSES].map((s) => (
                  <button key={s.value} type="button" role="tab" aria-selected={status === s.value} onClick={() => set("status", s.value)}
                    className={cn("min-h-10 shrink-0 rounded-full border px-3 text-sm font-medium", status === s.value ? "border-foreground bg-foreground text-background" : "text-muted-foreground")}>
                    {s.label}{s.value !== "all" && ` (${count(s.value as EsignStatus)})`}
                  </button>
                ))}
              </div>
            </div>

            {shown.length === 0 ? (
              <Card><CardContent className="flex flex-col items-center gap-3 p-10 text-center">
                <FileSignature className="h-10 w-10 text-muted-foreground" />
                <p className="font-medium">{requests.length === 0 ? "No signature requests yet" : "Nothing matches that search"}</p>
                {requests.length === 0 && <Button asChild><Link to="/esignatures/new">Upload a PDF to start</Link></Button>}
              </CardContent></Card>
            ) : (
              <ul className="divide-y rounded-lg border bg-card">
                {shown.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
                    <div className="min-w-0 flex-1 basis-56">
                      <Link to={`/esignatures/${r.id}`} className="block truncate font-medium underline-offset-2 hover:underline">{r.title}</Link>
                      <p className="truncate text-xs text-muted-foreground">
                        {r.esign_recipients.map((p) => p.name).join(", ") || "No recipients yet"} · Created {day(r.created_at)}
                        {r.completed_at && ` · Completed ${day(r.completed_at)}`}
                      </p>
                    </div>
                    <span className="text-sm text-muted-foreground">{progress(r)}</span>
                    <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", BADGE[r.status])}>{ESIGN_STATUS_LABEL[r.status]}</span>
                    {r.status === "draft" && (
                      <Button variant="ghost" size="icon" className="h-10 w-10" aria-label={`Delete draft ${r.title}`} disabled={remove.isLoading}
                        onClick={() => { if (window.confirm(`Delete the draft "${r.title}"? This can't be undone.`)) remove.mutate(r.id); }}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
