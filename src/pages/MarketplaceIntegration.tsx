import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { DashboardLayout } from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { AlertCircle, CheckCircle2, Copy, ExternalLink, Save } from "lucide-react";
import { toast } from "sonner";
import { CONNECTABLE, INTEGRATIONS, STATUS_LABEL, type IntegrationEntry } from "@/lib/integration-catalog";
import { SchedulingIntegrations } from "@/components/SchedulingIntegrations";

const HOSTAWAY_LOGIN = "rentalwaivers";
const NONE = "__none__";
const WEBHOOK_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/marketplace-webhook`;
// Connections saved before the catalog existed stored a custom connection as "other".
const keyOf = (platform: string) => (platform === "other" ? "custom" : platform);

interface Connection {
  id: string; platform: string; default_template_id: string | null; is_active: boolean; webhook_secret: string | null;
}
interface Status {
  integration_id: string; setup_checked_at: string | null; auth_verified_at: string | null; last_event_at: string | null;
  last_booking_at: string | null; last_success_at: string | null; last_error: string | null; last_error_at: string | null;
}
interface Draft { templateId: string; isActive: boolean }
interface Check { name: string; ok: boolean; detail: string }

const when = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString() : "Never");

/** Calls an administrator action on the server and returns its JSON, or throws its message. */
async function adminAction(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("marketplace-webhook", { body });
  if (error) {
    let message = "The request failed. Try again.";
    try { message = (await (error as any).context?.json())?.error || message; } catch { /* keep default */ }
    throw new Error(message);
  }
  return data;
}

export default function MarketplaceIntegration() {
  const { profile, roles } = useAuth();
  const orgId = profile?.org_id;
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const selected = CONNECTABLE.find((c) => c.platformKey === params.get("platform")) ?? CONNECTABLE[0];
  const platform = selected.platformKey!;

  // Unsaved edits are kept per booking system, so switching never carries one system's choices to another.
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [saveErrors, setSaveErrors] = useState<Record<string, string>>({});
  const [keys, setKeys] = useState<Record<string, Record<string, string>>>({});
  const [checks, setChecks] = useState<Record<string, { passed: boolean; checks: Check[] }>>({});

  const connections = useQuery({
    queryKey: ["integrations", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase.from("marketplace_integrations")
        .select("id, platform, default_template_id, is_active, webhook_secret").eq("org_id", orgId!);
      if (error) throw error;
      return (data ?? []) as Connection[];
    },
  });
  const templates = useQuery({
    queryKey: ["integration-templates", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase.from("templates").select("id, name").eq("org_id", orgId!).eq("is_active", true).order("name");
      if (error) throw error;
      return data ?? [];
    },
  });
  // Server-recorded facts. If they cannot be read, the screen says so instead of guessing.
  const statuses = useQuery({
    queryKey: ["integration-status", orgId],
    enabled: !!orgId,
    retry: false,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("integration_status").select("*").eq("org_id", orgId);
      if (error) throw error;
      return (data ?? []) as Status[];
    },
  });

  const rowFor = (key: string) => connections.data?.find((c) => keyOf(c.platform) === key);
  const row = rowFor(platform);
  const status = row ? statuses.data?.find((s) => s.integration_id === row.id) : undefined;
  const saved: Draft = { templateId: row?.default_template_id ?? "", isActive: row?.is_active ?? true };
  const draft = drafts[platform] ?? saved;
  const dirty = !!row && (draft.templateId !== saved.templateId || draft.isActive !== saved.isActive);
  const setDraft = (patch: Partial<Draft>) => setDrafts((d) => ({ ...d, [platform]: { ...draft, ...patch } }));
  const refresh = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ["integrations", orgId] }),
    queryClient.invalidateQueries({ queryKey: ["integration-status", orgId] }),
  ]);

  const save = useMutation({
    mutationFn: async (target: { key: string; row?: Connection; draft: Draft }) => {
      const values = { default_template_id: target.draft.templateId || null, is_active: target.draft.isActive };
      // Only this booking system's own record is written, matched by its id. Others are never touched.
      const { error } = target.row
        ? await supabase.from("marketplace_integrations").update(values).eq("id", target.row.id).eq("org_id", orgId!)
        : await supabase.from("marketplace_integrations").insert({ org_id: orgId!, platform: target.key, ...values });
      if (error) throw new Error(error.message);
    },
    onSuccess: async (_d, target) => {
      setSaveErrors((e) => ({ ...e, [target.key]: "" }));
      await refresh();
      setDrafts((d) => { const { [target.key]: _gone, ...rest } = d; return rest; });
      toast.success("Saved");
    },
    onError: (err: Error, target) => setSaveErrors((e) => ({ ...e, [target.key]: `Not saved: ${err.message}. Your changes are still here; try again.` })),
  });
  const connect = useMutation({
    mutationFn: () => adminAction({ action: "connect", integration_id: row!.id, credentials: keys[platform] ?? {} }),
    onSuccess: async () => { setKeys((k) => ({ ...k, [platform]: {} })); await refresh(); toast.success("Keys accepted and booking notices registered"); },
    onError: (err: Error) => toast.error(err.message),
  });
  const setupCheck = useMutation({
    mutationFn: () => adminAction({ action: "setup_check", integration_id: row!.id }),
    onSuccess: async (data: any) => { setChecks((c) => ({ ...c, [platform]: data })); await refresh(); },
    onError: (err: Error) => toast.error(err.message),
  });
  const disconnect = useMutation({
    mutationFn: () => adminAction({ action: "disconnect", integration_id: row!.id }),
    onSuccess: async () => {
      setChecks((c) => ({ ...c, [platform]: undefined as any }));
      setDrafts((d) => { const { [platform]: _gone, ...rest } = d; return rest; });
      await refresh();
      toast.success(`${selected.name} disconnected`);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const copy = (text: string) => { navigator.clipboard.writeText(text); toast.success("Copied"); };
  const copyRow = (label: string, value: string) => (
    <div className="space-y-2">
      <Label>{label}</Label>
      <div className="flex gap-2">
        <Input value={value} readOnly aria-label={label} className="font-mono text-xs" />
        <Button variant="outline" size="icon" aria-label={`Copy ${label}`} onClick={() => copy(value)}><Copy className="h-4 w-4" /></Button>
      </div>
    </div>
  );
  const keyInput = (field: string, label: string, secret = false) => (
    <div className="space-y-2">
      <Label htmlFor={`${platform}-${field}`}>{label}</Label>
      <Input id={`${platform}-${field}`} type={secret ? "password" : "text"} autoComplete="off" value={keys[platform]?.[field] ?? ""}
        onChange={(e) => setKeys((k) => ({ ...k, [platform]: { ...k[platform], [field]: e.target.value } }))} />
    </div>
  );

  const state = (key: string): { label: string; tone: "outline" | "secondary" | "default" } => {
    const r = rowFor(key);
    if (!r) return { label: "Not set up", tone: "outline" };
    if (drafts[key] && (drafts[key].templateId !== (r.default_template_id ?? "") || drafts[key].isActive !== r.is_active)) return { label: "Unsaved changes", tone: "secondary" };
    return r.is_active ? { label: "Turned on", tone: "default" } : { label: "Paused", tone: "secondary" };
  };

  if (!orgId || connections.isLoading) {
    return <DashboardLayout><div className="flex items-center justify-center py-20" role="status" aria-label="Loading integrations">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" /></div></DashboardLayout>;
  }

  const result = checks[platform];
  const others = INTEGRATIONS.filter((i) => i.matrix && i.status !== "direct");

  return (
    <DashboardLayout>
      <div className="animate-fade-in max-w-2xl">
        <div className="mb-8">
          <h1 className="font-heading text-2xl font-bold">Integrations</h1>
          <p className="text-sm text-muted-foreground mt-1">Email a waiver request when a guest books. Each booking system is set up separately.</p>
        </div>

        {connections.isError ? (
          <Card role="alert">
            <CardContent className="pt-6 space-y-3">
              <p className="text-sm flex gap-2"><AlertCircle className="h-4 w-4 shrink-0 text-destructive mt-0.5" />Your connections could not be loaded, so nothing is shown and nothing can be overwritten.</p>
              <Button variant="outline" onClick={() => connections.refetch()}>Try again</Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-6">
            {!roles.includes("admin") && (
              <p className="text-sm text-muted-foreground" role="note">Only an account administrator can see and change connections.</p>
            )}
            <Card>
              <CardHeader><CardTitle className="text-base">1. Pick your booking system</CardTitle></CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-3">
                  {CONNECTABLE.map((c) => {
                    const s = state(c.platformKey!);
                    return (
                      <Button key={c.platformKey} type="button" variant={platform === c.platformKey ? "default" : "outline"}
                        aria-pressed={platform === c.platformKey} className="h-auto min-h-14 flex-col gap-1 py-2 whitespace-normal"
                        onClick={() => setParams((prev) => { const next = new URLSearchParams(prev); next.set("platform", c.platformKey!); return next; })}>
                        <span>{c.name}</span>
                        <span className="text-[11px] font-normal opacity-80" data-testid={`state-${c.platformKey}`}>{s.label}</span>
                      </Button>
                    );
                  })}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">2. {selected.name}: waiver and on/off</CardTitle>
                <CardDescription>{selected.method}. {selected.authentication.split(". ")[0]}.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <Select value={draft.templateId || NONE} onValueChange={(v) => setDraft({ templateId: v === NONE ? "" : v })}>
                  <SelectTrigger aria-label="Waiver to send"><SelectValue placeholder="Standard liability waiver" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>Standard liability waiver</SelectItem>
                    {(templates.data ?? []).filter((t) => t.id).map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
                  </SelectContent>
                </Select>
                {templates.isError && <p className="text-sm text-destructive" role="alert">Your waivers could not be loaded. The saved choice is kept.</p>}
                <div className="flex items-center justify-between gap-4">
                  <Label htmlFor="integration-active" className="text-sm font-medium">Turned on</Label>
                  <Switch id="integration-active" checked={draft.isActive} onCheckedChange={(v) => setDraft({ isActive: v })} />
                </div>
                {saveErrors[platform] && <p className="text-sm text-destructive" role="alert">{saveErrors[platform]}</p>}
                {dirty && !saveErrors[platform] && <p className="text-sm text-muted-foreground">You have unsaved changes for {selected.name}.</p>}
                <Button onClick={() => save.mutate({ key: platform, row, draft })} disabled={save.isLoading} className="w-full gap-2">
                  <Save className="h-4 w-4" /> {save.isLoading ? "Saving..." : row ? `Save ${selected.name}` : `Set up ${selected.name}`}
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">3. Connect {selected.name}</CardTitle>
                {!row && <CardDescription>Press “Set up {selected.name}” above to get this connection's own details.</CardDescription>}
              </CardHeader>
              {row && (
                <CardContent className="space-y-4">
                  {selected.setup === "basic_auth" && <>{copyRow("Webhook URL", WEBHOOK_URL)}{copyRow("Login", HOSTAWAY_LOGIN)}{copyRow("Password", row.webhook_secret ?? "")}</>}
                  {selected.setup === "secret_header" && <>{copyRow("Webhook URL", WEBHOOK_URL)}{copyRow("Webhook Secret", row.webhook_secret ?? "")}
                    <p className="text-sm text-muted-foreground">Send the secret in a header named <code className="bg-accent px-1 rounded">x-webhook-secret</code>.</p></>}
                  {selected.setup === "url_key" && <>{copyRow("Private webhook address", `${WEBHOOK_URL}?connection=${row.id}&key=${row.webhook_secret ?? ""}`)}
                    <p className="text-sm text-muted-foreground">Treat this address like a password.</p></>}
                  {selected.setup === "guesty_keys" && <>{keyInput("client_id", "Guesty Client ID")}{keyInput("client_secret", "Guesty Client Secret", true)}</>}
                  {selected.setup === "uplisting_key" && keyInput("api_key", "Uplisting API key", true)}
                  {(selected.setup === "guesty_keys" || selected.setup === "uplisting_key") && (
                    <div className="space-y-2">
                      <Button variant="outline" className="w-full" disabled={connect.isLoading} onClick={() => connect.mutate()}>
                        {connect.isLoading ? "Connecting..." : `Connect ${selected.name}`}
                      </Button>
                      <p className="text-sm text-muted-foreground">Keys are stored on the server and are never shown again. Enter them again to replace them.</p>
                    </div>
                  )}
                  <ol className="list-decimal list-inside space-y-1 text-sm text-muted-foreground">
                    {selected.setupSteps.map((s) => <li key={s}>{s}</li>)}
                  </ol>
                  <Link to={`/integrations/${selected.slug}`} className="text-sm text-primary inline-flex items-center gap-1">
                    Full {selected.name} guide, fields and limits <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </CardContent>
              )}
            </Card>

            {row && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">4. Check and status</CardTitle>
                  <CardDescription>These are four different things. Only a real booking proves the connection works end to end.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm" data-testid="status-list">
                    <dt className="text-muted-foreground">Settings saved</dt><dd>Yes</dd>
                    <dt className="text-muted-foreground">Turned on</dt><dd>{row.is_active ? "Yes" : "No, paused"}</dd>
                    {statuses.isError ? (
                      <><dt className="text-muted-foreground">Activity</dt><dd>Not available yet. Sign-in and booking checks cannot be shown until status recording is switched on.</dd></>
                    ) : (<>
                      <dt className="text-muted-foreground">Setup check</dt><dd>{status?.setup_checked_at ? `Passed ${when(status.setup_checked_at)}` : "Not run"}</dd>
                      <dt className="text-muted-foreground">Sign-in verified</dt><dd>{status?.auth_verified_at ? `Yes, a real delivery arrived ${when(status.auth_verified_at)}` : `Not yet. No delivery from ${selected.name} has arrived.`}</dd>
                      <dt className="text-muted-foreground">Booking flow verified</dt><dd>{status?.last_success_at ? `Yes, a waiver request was sent ${when(status.last_success_at)}` : "Not yet. No booking has produced a waiver request."}</dd>
                      <dt className="text-muted-foreground">Last booking received</dt><dd>{when(status?.last_booking_at)}</dd>
                      {status?.last_error && <><dt className="text-muted-foreground">Last problem</dt><dd className="text-destructive">{status.last_error} ({when(status.last_error_at)})</dd></>}
                    </>)}
                  </dl>
                  <Button variant="outline" className="w-full" disabled={setupCheck.isLoading || dirty} onClick={() => setupCheck.mutate()}>
                    {setupCheck.isLoading ? "Checking..." : "Run setup check"}
                  </Button>
                  <p className="text-xs text-muted-foreground">The setup check reads a built-in sample booking and your saved settings. It sends no email, uses no credits, changes no booking and does not contact {selected.name}.</p>
                  {result && (
                    <ul className="space-y-2 text-sm" aria-label="Setup check results">
                      {result.checks.map((c) => (
                        <li key={c.name} className="flex gap-2">
                          {c.ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-primary mt-0.5" /> : <AlertCircle className="h-4 w-4 shrink-0 text-destructive mt-0.5" />}
                          <span><span className="font-medium">{c.name}:</span> {c.detail}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <Button variant="ghost" className="w-full text-destructive hover:text-destructive" disabled={disconnect.isLoading}
                    onClick={() => { if (window.confirm(`Disconnect ${selected.name}? Its details stop working and stored keys are removed. Other booking systems are not affected.`)) disconnect.mutate(); }}>
                    {disconnect.isLoading ? "Disconnecting..." : `Disconnect ${selected.name}`}
                  </Button>
                </CardContent>
              </Card>
            )}

            {roles.includes("admin") && (
              <SchedulingIntegrations orgId={orgId} rows={connections.data ?? []} templates={templates.data ?? []} onRows={refresh} />
            )}

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Other booking systems</CardTitle>
                <CardDescription>No direct connection exists for these. Each guide says what works today.</CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2 text-sm">
                  {others.map((o: IntegrationEntry) => (
                    <li key={o.slug} className="flex flex-wrap items-center justify-between gap-2">
                      <Link to={`/integrations/${o.slug}`} className="font-medium underline">{o.name}</Link>
                      <Badge variant="outline">{o.status === "unavailable" ? STATUS_LABEL.unavailable : "Through Zapier, using Custom"}</Badge>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>

            <p className="text-sm text-muted-foreground">
              For status checks from your own software, see <Link to="/settings/api-keys" className="underline text-foreground">API Keys</Link> and{" "}
              <Link to="/settings/webhooks" className="underline text-foreground">Webhooks</Link>.
            </p>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
