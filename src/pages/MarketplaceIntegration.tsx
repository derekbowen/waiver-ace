import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { DashboardLayout } from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Save, Copy, Check } from "lucide-react";
import { toast } from "sonner";
import { Link } from "react-router-dom";

const HOSTAWAY_LOGIN = "rentalwaivers";
const PLATFORMS = [
  { value: "hostaway", label: "Hostaway" },
  { value: "guesty", label: "Guesty" },
  { value: "sharetribe", label: "ShareTribe" },
  { value: "other", label: "Other" },
];

interface Template {
  id: string;
  name: string;
}

export default function MarketplaceIntegration() {
  const { profile } = useAuth();
  const [integration, setIntegration] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [templates, setTemplates] = useState<Template[]>([]);

  // Form state
  const [platform, setPlatform] = useState("sharetribe");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [apiBaseUrl, setApiBaseUrl] = useState("");
  const [defaultTemplateId, setDefaultTemplateId] = useState<string>("");
  const [isActive, setIsActive] = useState(true);

  useEffect(() => {
    if (!profile?.org_id) return;

    // Load integration + templates in parallel
    Promise.all([
      supabase
        .from("marketplace_integrations")
        .select("*")
        .eq("org_id", profile.org_id)
        .limit(1),
      supabase
        .from("templates")
        .select("id, name")
        .eq("org_id", profile.org_id)
        .eq("is_active", true)
        .order("name"),
    ]).then(([intRes, tmplRes]) => {
      if (intRes.data && intRes.data.length > 0) {
        const int = intRes.data[0];
        setIntegration(int);
        setPlatform(PLATFORMS.some((p) => p.value === int.platform) ? int.platform : "other");
        setClientId(int.client_id || "");
        setClientSecret(int.client_secret || "");
        setApiBaseUrl(int.api_base_url || "");
        setDefaultTemplateId(int.default_template_id || "");
        setIsActive(int.is_active);
      }
      setTemplates(tmplRes.data || []);
      setLoading(false);
    });
  }, [profile?.org_id]);

  const webhookUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/marketplace-webhook`;
  const webhookSecret = integration?.webhook_secret || "Save to generate";

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    toast.success("Copied to clipboard");
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSave = async () => {
    if (!profile?.org_id) return;
    setSaving(true);
    try {
      const payload = {
        org_id: profile.org_id,
        platform,
        client_id: clientId.trim() || null,
        client_secret: clientSecret.trim() || null,
        api_base_url: apiBaseUrl.trim() || null,
        default_template_id: defaultTemplateId || null,
        is_active: isActive,
      };

      if (integration) {
        const { error } = await supabase
          .from("marketplace_integrations")
          .update(payload)
          .eq("id", integration.id);
        if (error) throw error;
      } else {
        const { data, error } = await supabase
          .from("marketplace_integrations")
          .insert(payload)
          .select()
          .single();
        if (error) throw error;
        setIntegration(data);
      }
      toast.success("Saved");
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <DashboardLayout>
        <div className="flex items-center justify-center py-20">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
      </DashboardLayout>
    );
  }

  const platformName = PLATFORMS.find((p) => p.value === platform)?.label ?? "your booking system";
  const copyRow = (label: string, value: string) => (
    <div className="space-y-2">
      <Label>{label}</Label>
      <div className="flex gap-2">
        <Input value={value} readOnly aria-label={label} className="font-mono text-xs" />
        <Button variant="outline" size="icon" aria-label={`Copy ${label}`} onClick={() => handleCopy(value)}>
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        </Button>
      </div>
    </div>
  );

  return (
    <DashboardLayout>
      <div className="animate-fade-in max-w-2xl">
        <div className="mb-8">
          <h1 className="font-heading text-2xl font-bold">Integrations</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Send a waiver automatically every time a guest books.
          </p>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">1. Pick your booking system</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-3">
                {PLATFORMS.map((p) => (
                  <Button
                    key={p.value}
                    type="button"
                    variant={platform === p.value ? "default" : "outline"}
                    aria-pressed={platform === p.value}
                    className="h-12"
                    onClick={() => setPlatform(p.value)}
                  >
                    {p.label}
                  </Button>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">2. Pick the waiver to send</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Select value={defaultTemplateId || "__none__"} onValueChange={(v) => setDefaultTemplateId(v === "__none__" ? "" : v)}>
                <SelectTrigger aria-label="Waiver to send">
                  <SelectValue placeholder="Standard liability waiver" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Standard liability waiver</SelectItem>
                  {templates.filter((t) => t.id).map((t) => (
                    <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {platform === "guesty" && (
                <div className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    Optional: add your Guesty Open API keys (Guesty → Integrations → API keys) to hold each booking as
                    reserved until the waiver is signed. Without them we still email the waiver.
                  </p>
                  <div className="space-y-2">
                    <Label htmlFor="client-id">Guesty Client ID</Label>
                    <Input id="client-id" value={clientId} onChange={(e) => setClientId(e.target.value)} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="client-secret">Guesty Client Secret</Label>
                    <Input id="client-secret" type="password" value={clientSecret} onChange={(e) => setClientSecret(e.target.value)} />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-4">
                <Label htmlFor="integration-active" className="text-sm font-medium">Turned on</Label>
                <Switch id="integration-active" checked={isActive} onCheckedChange={setIsActive} />
              </div>

              <Button onClick={handleSave} disabled={saving} className="w-full gap-2">
                <Save className="h-4 w-4" /> {saving ? "Saving..." : "Save"}
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">3. Paste these into {platformName}</CardTitle>
              {!integration && <CardDescription>Press Save above to get your details.</CardDescription>}
            </CardHeader>
            {integration && (
              <CardContent className="space-y-4">
                {copyRow("Webhook URL", webhookUrl)}
                {platform === "hostaway" && copyRow("Login", HOSTAWAY_LOGIN)}
                {copyRow(platform === "hostaway" ? "Password" : "Webhook Secret", webhookSecret)}

                {platform === "hostaway" && (
                  <div className="space-y-3 text-sm text-muted-foreground">
                    <ol className="list-decimal list-inside space-y-1">
                      <li>In Hostaway, open <span className="font-medium text-foreground">Settings → Integrations</span> and add a <span className="font-medium text-foreground">Unified Webhook</span>.</li>
                      <li>Paste the URL, Login and Password from above.</li>
                      <li>Select <span className="font-medium text-foreground">reservation created</span> and <span className="font-medium text-foreground">reservation updated</span>, then save.</li>
                    </ol>
                    <p>
                      Only confirmed bookings send a waiver, once per booking. Hostaway must have the guest's email address;
                      some channels, such as Airbnb, do not share it.
                    </p>
                  </div>
                )}

                {platform === "guesty" && (
                  <div className="space-y-3 text-sm text-muted-foreground">
                    <ol className="list-decimal list-inside space-y-1">
                      <li>In Guesty, open <span className="font-medium text-foreground">Integrations → Webhooks</span> and create a webhook with the URL above.</li>
                      <li>Add a custom header <code className="bg-accent px-1 rounded">x-webhook-secret</code> with the secret above.</li>
                      <li>Subscribe to the <span className="font-medium text-foreground">Reservation</span> events, then save.</li>
                    </ol>
                    <p>Only confirmed bookings send a waiver, once per booking.</p>
                  </div>
                )}

                {(platform === "sharetribe" || platform === "other") && (
                  <div className="space-y-3 text-sm text-muted-foreground">
                    <p>
                      Have your booking system send each new booking to the URL above, with the secret in an
                      <code className="bg-accent px-1 rounded mx-1">x-webhook-secret</code> header.
                    </p>
                    <details>
                      <summary className="cursor-pointer font-medium text-foreground">Developer details</summary>
                      <pre className="mt-3 bg-accent rounded-lg p-4 text-xs font-mono overflow-x-auto">
{`POST ${webhookUrl}
Headers:
  Content-Type: application/json
  x-webhook-secret: <your-secret>

Body:
{
  "customer_name": "Jane Smith",
  "customer_email": "jane@example.com",
  "booking_id": "bk_12345",
  "listing_id": "lst_pool_01",
  "listing_title": "Heated Pool with Slide",
  "booking_date": "2026-03-15",
  "state": "Florida"
}`}
                      </pre>
                    </details>
                  </div>
                )}
              </CardContent>
            )}
          </Card>

          <p className="text-sm text-muted-foreground">
            Building your own connection? See{" "}
            <Link to="/settings/api-keys" className="underline text-foreground">API Keys</Link> and{" "}
            <Link to="/settings/webhooks" className="underline text-foreground">Webhooks</Link>.
          </p>
        </div>
      </div>
    </DashboardLayout>
  );
}
