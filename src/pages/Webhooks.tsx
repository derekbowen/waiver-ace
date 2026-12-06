import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { DashboardLayout } from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Copy, Plus, Trash2, Send, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { WEBHOOK_EVENTS, WEBHOOK_RETRY_SCHEDULE, isZapierUrl, sampleWebhookPayload, webhookEventLabel } from "@/lib/webhook-events";

export default function Webhooks() {
  const { profile } = useAuth();
  const [endpoints, setEndpoints] = useState<any[]>([]);
  const [deliveries, setDeliveries] = useState<any[]>([]);
  // null while checking; false when the delivery system has not been switched on for this site yet.
  const [deliveryReady, setDeliveryReady] = useState<boolean | null>(null);
  const [url, setUrl] = useState("");
  const [selectedEvents, setSelectedEvents] = useState<string[]>(["envelope.completed"]);
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [testingId, setTestingId] = useState<string | null>(null);

  useEffect(() => {
    if (!profile?.org_id) { setLoading(false); return; }
    let live = true;
    (async () => {
      const [eps, recent] = await Promise.all([
        supabase.from("webhook_endpoints").select("*").eq("org_id", profile.org_id).order("created_at", { ascending: false }),
        (supabase.from("webhook_deliveries") as any)
          .select("id, webhook_endpoint_id, event_type, state, attempt, response_status, created_at, delivered_at, next_attempt_at")
          .not("event_id", "is", null)
          .order("created_at", { ascending: false })
          .limit(15),
      ]);
      if (!live) return;
      if (!eps.error) setEndpoints(eps.data || []);
      setDeliveryReady(!recent.error);
      if (!recent.error) setDeliveries(recent.data || []);
      setLoading(false);
    })();
    return () => { live = false; };
  }, [profile?.org_id]);

  const createEndpoint = async () => {
    if (!profile?.org_id || !url.trim() || selectedEvents.length === 0) return;
    if (!/^https:\/\//i.test(url.trim())) { toast.error("The address must start with https://"); return; }
    // The secret shown here is the exact key used to sign every notification.
    const secret = `whsec_${crypto.randomUUID().replace(/-/g, "")}${crypto.randomUUID().replace(/-/g, "")}`;
    const { data, error } = await supabase
      .from("webhook_endpoints")
      .insert({ org_id: profile.org_id, url: url.trim(), secret, events: selectedEvents })
      .select()
      .single();
    if (error) { toast.error(error.message); return; }
    setEndpoints([data, ...endpoints]);
    setCreatedSecret(secret);
    setUrl("");
    toast.success("Webhook added");
  };

  const deleteEndpoint = async (id: string) => {
    const { error } = await supabase.from("webhook_endpoints").delete().eq("id", id);
    if (error) { toast.error(error.message); return; }
    setEndpoints(endpoints.filter((e) => e.id !== id));
    toast.success("Webhook deleted");
  };

  const testEndpoint = async (ep: any) => {
    setTestingId(ep.id);
    try {
      const body = JSON.stringify(sampleWebhookPayload());
      const encoder = new TextEncoder();
      const key = await crypto.subtle.importKey("raw", encoder.encode(ep.secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
      const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(body));
      const signature = Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
      await fetch(ep.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Webhook-Signature": `sha256=${signature}`, "X-Webhook-Event": "envelope.completed" },
        body,
        mode: "no-cors",
      });
      toast.success("Sample sent from your browser. Check your receiver to confirm it arrived.");
    } catch (err: any) {
      toast.error("Could not send the sample: " + (err.message || "Network error"));
    } finally {
      setTestingId(null);
    }
  };

  const toggleEvent = (event: string) =>
    setSelectedEvents((prev) => (prev.includes(event) ? prev.filter((e) => e !== event) : [...prev, event]));

  const stateBadge = (d: any) =>
    d.state === "delivered" ? <Badge variant="secondary">Delivered</Badge>
      : d.state === "failed" ? <Badge variant="destructive">Failed</Badge>
      : <Badge variant="outline">{d.attempt > 0 ? "Retrying" : "Queued"}</Badge>;

  return (
    <DashboardLayout>
      <div className="animate-fade-in max-w-2xl">
        <div className="mb-8">
          <h1 className="font-heading text-2xl font-bold">Webhooks</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Get a notification at your own address the moment a waiver is sent, opened, completed, expired or canceled.
            Zapier connections you switch on appear here too.
          </p>
        </div>

        {deliveryReady === false && (
          <Card className="mb-6 border-warning/50 bg-warning/5">
            <CardContent className="pt-6 text-sm">
              Notification delivery is not switched on yet. You can add an address now, but nothing will be sent until it is.
            </CardContent>
          </Card>
        )}

        {createdSecret && (
          <Card className="mb-6 border-success/50 bg-success/5">
            <CardContent className="pt-6">
              <p className="text-sm font-medium mb-2">Signing secret — copy it now, it won't be shown again:</p>
              <div className="flex items-center gap-2">
                <code className="flex-1 overflow-x-auto rounded bg-card border px-3 py-2 text-sm font-mono">{createdSecret}</code>
                <Button variant="outline" size="icon" aria-label="Copy signing secret" onClick={() => { navigator.clipboard.writeText(createdSecret); toast.success("Copied"); }}>
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
              <Button variant="ghost" size="sm" className="mt-2" onClick={() => setCreatedSecret(null)}>Dismiss</Button>
            </CardContent>
          </Card>
        )}

        <Card className="mb-6">
          <CardHeader><CardTitle className="text-base">Add Endpoint</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="webhook-url">URL</Label>
              <Input id="webhook-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://your-app.com/webhooks/rental-waivers" />
            </div>
            <div className="space-y-2">
              <Label>Events</Label>
              <div className="grid gap-2 sm:grid-cols-2">
                {WEBHOOK_EVENTS.map((ev) => (
                  <div key={ev.type} className="flex items-start gap-2">
                    <Checkbox id={ev.type} className="mt-0.5" checked={selectedEvents.includes(ev.type)} onCheckedChange={() => toggleEvent(ev.type)} />
                    <Label htmlFor={ev.type} className="cursor-pointer text-sm font-normal leading-snug">
                      {ev.label}
                      <span className="block font-mono text-xs text-muted-foreground">{ev.type}</span>
                    </Label>
                  </div>
                ))}
              </div>
            </div>
            <Button onClick={createEndpoint} disabled={!url.trim() || selectedEvents.length === 0} className="gap-2">
              <Plus className="h-4 w-4" /> Add Webhook
            </Button>
          </CardContent>
        </Card>

        <Card className="mb-6">
          <CardHeader><CardTitle className="text-base">Endpoints</CardTitle></CardHeader>
          <CardContent>
            {loading ? (
              <p className="text-sm text-muted-foreground">Loading…</p>
            ) : endpoints.length === 0 ? (
              <p className="text-sm text-muted-foreground">No webhook endpoints</p>
            ) : (
              <div className="space-y-3">
                {endpoints.map((ep) => (
                  <div key={ep.id} className="flex items-center justify-between gap-3 rounded-lg border p-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {isZapierUrl(ep.url) && <Badge variant="secondary">Zapier</Badge>}
                        <Badge variant={ep.is_active ? "secondary" : "outline"}>{ep.is_active ? "Active" : "Switched off"}</Badge>
                      </div>
                      <p className="mt-1 break-all text-sm font-mono">{ep.url}</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {(ep.events as string[])?.map(webhookEventLabel).join(", ")}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button variant="ghost" size="icon" onClick={() => testEndpoint(ep)} disabled={testingId === ep.id} title="Send a sample notification" aria-label="Send a sample notification">
                        {testingId === ep.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                      </Button>
                      <Button variant="ghost" size="icon" onClick={() => deleteEndpoint(ep.id)} className="text-destructive" aria-label="Delete webhook">
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {deliveryReady && (
          <Card className="mb-6">
            <CardHeader>
              <CardTitle className="text-base">Recent deliveries</CardTitle>
              <CardDescription>The last 15 notifications and what your address answered.</CardDescription>
            </CardHeader>
            <CardContent>
              {deliveries.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nothing sent yet</p>
              ) : (
                <div className="space-y-2">
                  {deliveries.map((d) => (
                    <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
                      <div>
                        <p className="font-medium">{webhookEventLabel(d.event_type)}</p>
                        <p className="text-xs text-muted-foreground">{new Date(d.created_at).toLocaleString()}</p>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        {d.response_status ? <span>Answer {d.response_status}</span> : null}
                        {d.attempt > 1 ? <span>Attempt {d.attempt}</span> : null}
                        {stateBadge(d)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader><CardTitle className="text-base">How delivery works</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm text-muted-foreground">
            <p>Each event is sent once as a JSON POST. Answer with any 2xx status within 10 seconds to confirm it.</p>
            <p>If your address is down, we try again after {WEBHOOK_RETRY_SCHEDULE.join(", ")}, then stop. Answering 410 switches the endpoint off.</p>
            <p>
              Every attempt for the same event carries the same <span className="font-mono">X-Webhook-Id</span>, so you can ignore repeats.
              <span className="font-mono"> X-Webhook-Signature</span> is <span className="font-mono">sha256=</span> followed by the HMAC-SHA256 of the raw body, keyed with your signing secret.
            </p>
            <p>Group waivers send one completed event per person who signs. Drafts never send anything.</p>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
