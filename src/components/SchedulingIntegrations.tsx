import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { AlertCircle, CheckCircle2, ExternalLink, RefreshCw, Save } from "lucide-react";
import { toast } from "sonner";
import {
  bookingStatus, DEFAULT_RULE, remindLabel, SCHEDULING_EXAMPLE, SCHEDULING_INTEGRATIONS,
  type SchedulingDef, type SchedulingRule,
} from "@/lib/scheduling-integrations";

const NONE = "none";
interface Row { id: string; platform: string; is_active: boolean }
interface Check { name: string; ok: boolean; detail: string }
interface Booking {
  envelope_id: string; reference: string; booking_type: string; session: string; guest_name: string; guest_email: string;
  mode: string; waiver_status: string; signed_count: number; reminder_due: string | null;
}
interface State {
  connected: boolean; account: { name: string; email: string } | null; types: { id: string; name: string }[];
  rules: Record<string, SchedulingRule>; remind_choices: number[]; is_active: boolean;
  status: { auth_verified_at: string | null; last_success_at: string | null; last_booking_at: string | null; last_error: string | null; last_error_at: string | null } | null;
  bookings: Booking[]; problems: { reference: string; error: string; at: string }[];
}

const when = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString() : "Not yet");

async function action(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("marketplace-webhook", { body });
  if (error) {
    let message = "The request failed. Try again.";
    try { message = (await (error as any).context?.json())?.error || message; } catch { /* keep default */ }
    throw new Error(message);
  }
  return data;
}

function SchedulingCard({ def, orgId, row, templates, onRows }: {
  def: SchedulingDef; orgId: string; row?: Row; templates: { id: string; name: string }[]; onRows: () => Promise<unknown>;
}) {
  const queryClient = useQueryClient();
  const key = ["scheduling-state", row?.id];
  const [token, setToken] = useState("");
  const [draft, setDraft] = useState<Record<string, SchedulingRule> | null>(null);
  const [checks, setChecks] = useState<Check[] | null>(null);

  const state = useQuery({
    queryKey: key, enabled: !!row, retry: false,
    queryFn: async () => (await action({ action: "scheduling_state", integration_id: row?.id })) as State,
  });
  const data = state.data;
  const rules = draft ?? data?.rules ?? {};
  const ruleFor = (id: string): SchedulingRule => rules[id] ?? DEFAULT_RULE;
  const setRule = (id: string, patch: Partial<SchedulingRule>) => setDraft({ ...rules, [id]: { ...ruleFor(id), ...patch } });
  const accept = (next: State) => { queryClient.setQueryData(key, next); setDraft(null); };
  // A fresh load replaces unsaved edits only when there are none.
  useEffect(() => { if (!data) setDraft(null); }, [data]);

  const connect = useMutation({
    mutationFn: async () => {
      let id = row?.id;
      if (!id) {
        // This connection's own record, matched by id from here on. Other booking systems are never touched.
        const { data: made, error } = await supabase.from("marketplace_integrations")
          .insert({ org_id: orgId, platform: def.key, is_active: true }).select("id").single();
        if (error || !made) throw new Error(error?.message || "The connection could not be created");
        id = made.id;
        await onRows();
      }
      return { id, next: (await action({ action: "connect", integration_id: id, credentials: { token: token.trim() } })) as State };
    },
    onSuccess: ({ id, next }) => { setToken(""); queryClient.setQueryData(["scheduling-state", id], next); setDraft(null); toast.success(`${def.name} connected`); },
    onError: (e: Error) => toast.error(e.message),
  });
  const save = useMutation({
    mutationFn: async () => (await action({ action: "scheduling_save", integration_id: row?.id, rules })) as State,
    onSuccess: (next) => { accept(next); toast.success("Saved"); },
    onError: (e: Error) => toast.error(`Not saved: ${e.message}`),
  });
  const refresh = useMutation({
    mutationFn: async () => (await action({ action: "scheduling_refresh", integration_id: row?.id })) as State,
    onSuccess: (next) => { queryClient.setQueryData(key, next); toast.success(`${def.name} ${def.typeWord}s updated`); },
    onError: (e: Error) => toast.error(e.message),
  });
  const test = useMutation({
    mutationFn: () => action({ action: "scheduling_test", integration_id: row?.id }),
    onSuccess: (result: any) => {
      setChecks(result.checks);
      // TidyCal's signed test notice arrives a few seconds later; read the result once it has.
      if (result.wait_for_signed_notice) [4000, 10000].forEach((ms) => setTimeout(() => queryClient.invalidateQueries({ queryKey: key }), ms));
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const pause = useMutation({
    mutationFn: async (on: boolean) => {
      const { error } = await supabase.from("marketplace_integrations").update({ is_active: on }).eq("id", row?.id).eq("org_id", orgId);
      if (error) throw new Error(error.message);
    },
    onSuccess: async () => { await onRows(); await queryClient.invalidateQueries({ queryKey: key }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const disconnect = useMutation({
    mutationFn: () => action({ action: "disconnect", integration_id: row?.id }),
    onSuccess: async () => { setChecks(null); setDraft(null); await onRows(); await queryClient.invalidateQueries({ queryKey: key }); toast.success(`${def.name} disconnected`); },
    onError: (e: Error) => toast.error(e.message),
  });

  const connected = !!data?.connected;
  const guide = (
    <details className="text-sm">
      <summary className="cursor-pointer font-medium">Setup guide and how it behaves</summary>
      <div className="mt-3 space-y-3 text-muted-foreground">
        <ol className="list-decimal list-inside space-y-1">{def.setup.map((s) => <li key={s}>{s}</li>)}</ol>
        <p>{SCHEDULING_EXAMPLE}</p>
        <div>
          <p className="font-medium text-foreground">What each {def.name} notice does</p>
          <ul className="list-disc list-inside space-y-1">{def.events.map((s) => <li key={s}>{s}</li>)}</ul>
        </div>
        <div>
          <p className="font-medium text-foreground">Good to know</p>
          <ul className="list-disc list-inside space-y-1">{def.notes.map((s) => <li key={s}>{s}</li>)}</ul>
        </div>
        <a href={def.docsUrl} target="_blank" rel="noreferrer" className="text-primary inline-flex items-center gap-1">
          {def.name} developer documentation <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>
    </details>
  );

  return (
    <Card data-testid={`scheduling-${def.key}`}>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">{def.name}</CardTitle>
          <div className="flex flex-wrap gap-2">
            <Badge variant="secondary">In testing</Badge>
            <Badge variant={connected ? "default" : "outline"}>{connected ? (row?.is_active ? "Connected" : "Paused") : "Not connected"}</Badge>
          </div>
        </div>
        <CardDescription>{def.summary} Not yet confirmed with a live {def.name} booking.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {state.isError && <p className="text-sm text-destructive" role="alert">{(state.error as Error).message}</p>}

        {def.key === "tidycal" && !connected && <p className="text-sm text-muted-foreground">Open for the live booking test on the owner account only. Paste the token below; it is stored encrypted and never shown again.</p>}
        {def.key === "calendly" && !connected && <p className="text-sm text-muted-foreground">Customer sign-in setup is required before Calendly can be connected. Not available yet.</p>}
        {!connected && !state.isError && def.key !== "calendly" && (
          <div className="space-y-3">
            <div className="space-y-2">
              <Label htmlFor={`${def.key}-token`}>{def.name} personal access token</Label>
              <Input id={`${def.key}-token`} type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} />
              <p className="text-xs text-muted-foreground">
                {def.tokenHelp}{" "}
                <a href={def.tokenUrl} target="_blank" rel="noreferrer" className="text-primary underline">Open {def.name}</a>
              </p>
            </div>
            <Button className="w-full" disabled={connect.isLoading || token.trim().length < 20} onClick={() => connect.mutate()}>
              {connect.isLoading ? "Connecting…" : `Connect ${def.name}`}
            </Button>
          </div>
        )}

        {connected && data && (<>
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <p>Connected as <span className="font-medium">{data.account?.name || data.account?.email || def.name}</span>
              {data.account?.name && data.account?.email ? ` (${data.account.email})` : ""}</p>
            <div className="flex items-center gap-2">
              <Label htmlFor={`${def.key}-on`} className="text-sm">Turned on</Label>
              <Switch id={`${def.key}-on`} checked={!!row?.is_active} disabled={pause.isLoading} onCheckedChange={(v) => pause.mutate(v)} />
            </div>
          </div>

          <section className="space-y-3" aria-label={`${def.name} ${def.typeWord}s`}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-heading text-sm font-semibold">Which {def.typeWord}s need a waiver</h3>
              <Button variant="ghost" size="sm" className="gap-1" disabled={refresh.isLoading} onClick={() => refresh.mutate()}>
                <RefreshCw className="h-3.5 w-3.5" /> Refresh
              </Button>
            </div>
            {data.types.length === 0 && <p className="text-sm text-muted-foreground">No {def.typeWord}s were found in your {def.name} account. Create one there, then press Refresh.</p>}
            {data.types.map((t) => {
              const r = ruleFor(t.id);
              return (
                <div key={t.id} className="rounded-md border p-3 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <Label htmlFor={`${def.key}-${t.id}-on`} className="text-sm font-medium break-words">{t.name}</Label>
                    <Switch id={`${def.key}-${t.id}-on`} aria-label={`Send a waiver for ${t.name}`} checked={r.enabled} onCheckedChange={(v) => setRule(t.id, { enabled: v })} />
                  </div>
                  {r.enabled && (
                    <div className="grid gap-3 sm:grid-cols-3">
                      <Select value={r.template_id || NONE} onValueChange={(v) => setRule(t.id, { template_id: v === NONE ? null : v })}>
                        <SelectTrigger aria-label={`Waiver for ${t.name}`}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NONE}>Standard liability waiver</SelectItem>
                          {templates.filter((x) => x.id).map((x) => <SelectItem key={x.id} value={x.id}>{x.name}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <Select value={r.mode} onValueChange={(v) => setRule(t.id, { mode: v === "group" ? "group" : "individual" })}>
                        <SelectTrigger aria-label={`Who signs for ${t.name}`}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="individual">Individual: the booker signs</SelectItem>
                          <SelectItem value="group">Group: everyone attending signs</SelectItem>
                        </SelectContent>
                      </Select>
                      <Select value={String(r.remind_hours)} onValueChange={(v) => setRule(t.id, { remind_hours: Number(v) })}>
                        <SelectTrigger aria-label={`Reminder for ${t.name}`}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {(data.remind_choices ?? [0, 24]).map((h) => <SelectItem key={h} value={String(h)}>{remindLabel(h)}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>
              );
            })}
            {draft && <p className="text-sm text-muted-foreground">You have unsaved changes for {def.name}.</p>}
            <Button className="w-full gap-2" disabled={!draft || save.isLoading} onClick={() => save.mutate()}>
              <Save className="h-4 w-4" /> {save.isLoading ? "Saving..." : `Save ${def.name} settings`}
            </Button>
          </section>

          <section className="space-y-3" aria-label={`${def.name} connection check`}>
            <h3 className="font-heading text-sm font-semibold">Connection check</h3>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-muted-foreground">Signed notice received</dt><dd>{when(data.status?.auth_verified_at)}</dd>
              <dt className="text-muted-foreground">Last booking received</dt><dd>{when(data.status?.last_booking_at)}</dd>
              <dt className="text-muted-foreground">Last waiver sent</dt><dd>{when(data.status?.last_success_at)}</dd>
              {data.status?.last_error && <><dt className="text-muted-foreground">Last problem</dt><dd className="text-destructive">{data.status.last_error} ({when(data.status.last_error_at)})</dd></>}
            </dl>
            <Button variant="outline" className="w-full" disabled={test.isLoading || !!draft} onClick={() => test.mutate()}>
              {test.isLoading ? "Testing..." : "Test connection"}
            </Button>
            <p className="text-xs text-muted-foreground">Sends no waiver and uses no credits. Only a real booking proves the whole flow.</p>
            {checks && (
              <ul className="space-y-2 text-sm" aria-label="Connection test results">
                {checks.map((c) => (
                  <li key={c.name} className="flex gap-2">
                    {c.ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-primary mt-0.5" /> : <AlertCircle className="h-4 w-4 shrink-0 text-destructive mt-0.5" />}
                    <span><span className="font-medium">{c.name}:</span> {c.detail}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-2" aria-label={`${def.name} recent bookings`}>
            <h3 className="font-heading text-sm font-semibold">Recent bookings</h3>
            {data.problems.map((p) => (
              <p key={`${p.reference}-${p.at}`} className="text-sm text-destructive" role="alert">
                Booking {p.reference}: {p.error} ({when(p.at)}). {def.name} retries automatically and the same waiver is sent, never a second one.
              </p>
            ))}
            {data.bookings.length === 0 ? <p className="text-sm text-muted-foreground">No bookings have arrived yet.</p> : (
              <ul className="divide-y rounded-md border text-sm">
                {data.bookings.map((b) => {
                  const s = bookingStatus(b);
                  return (
                    <li key={b.envelope_id} className="p-3 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium break-words">{b.booking_type || "Booking"}</span>
                        <Badge variant={s.done ? "default" : "outline"}>{s.label}</Badge>
                      </div>
                      <p className="text-muted-foreground break-words">{b.guest_name || b.guest_email}{b.session ? ` · ${b.session}` : ""} · {b.mode === "group" ? "Group" : "Individual"}</p>
                      <p className="text-xs text-muted-foreground break-all">Booking reference {b.reference}</p>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <Button variant="ghost" className="w-full text-destructive hover:text-destructive" disabled={disconnect.isLoading}
            onClick={() => { if (window.confirm(`Disconnect ${def.name}? Booking notices are removed from ${def.name} and the stored token is deleted. Waivers already sent are not affected.`)) disconnect.mutate(); }}>
            {disconnect.isLoading ? "Disconnecting..." : `Disconnect ${def.name}`}
          </Button>
        </>)}
        {guide}
      </CardContent>
    </Card>
  );
}

/** TidyCal and Calendly cards. Shown only to accounts allowed to use them while they are in testing. */
export function SchedulingIntegrations({ orgId, rows, templates, onRows }: {
  orgId: string; rows: Row[]; templates: { id: string; name: string }[]; onRows: () => Promise<unknown>;
}) {
  const access = useQuery({
    queryKey: ["scheduling-access", orgId], retry: false, staleTime: 5 * 60_000,
    queryFn: async () => !!(await action({ action: "scheduling_access" }))?.allowed,
  });
  if (!access.data) return null;
  return (
    <section className="space-y-4" aria-label="Scheduling tools">
      <div>
        <h2 className="font-heading text-lg font-semibold">Scheduling tools</h2>
        <p className="text-sm text-muted-foreground">TidyCal and Calendly are in testing and visible only to you. They open to customers after a real booking is tested end to end.</p>
      </div>
      {SCHEDULING_INTEGRATIONS.map((def) => (
        <SchedulingCard key={def.key} def={def} orgId={orgId} row={rows.find((r) => r.platform === def.key)} templates={templates} onRows={onRows} />
      ))}
    </section>
  );
}
