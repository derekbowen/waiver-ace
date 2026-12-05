import { BuyCreditsLink } from "@/components/BuyCreditsLink";
import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useWallet } from "@/hooks/useWallet";
import { DashboardLayout } from "@/components/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { FileText, Mail, CheckCircle, Clock, Coins, AlertTriangle, MessageSquare, ReceiptText, Send, Tablet, ScanLine, Sparkles } from "lucide-react";
import { toast } from "sonner";

interface PageStat { path: string; views: number; signups: number }
interface RecentRow { id: string; signer_name: string | null; signer_email: string | null; status: string; created_at: string }

export default function Dashboard() {
  const { profile, roles, refreshWallet } = useAuth();
  const { credits, status, isPaused, isLow, isOverdraft, loading: walletLoading } = useWallet();
  const [stats, setStats] = useState({ templates: 0, sent: 0, completed: 0, pending: 0, expired: 0 });
  const [pageStats, setPageStats] = useState<PageStat[]>([]);
  const [recent, setRecent] = useState<RecentRow[]>([]);
  const [statsLoaded, setStatsLoaded] = useState(false);
  const isAdmin = roles.includes("admin");

  const fetchStats = useCallback(async () => {
    if (!profile?.org_id) return;
    const [templates, envelopes, rec] = await Promise.all([
      supabase.from("templates").select("id", { count: "exact", head: true }).eq("org_id", profile.org_id!),
      supabase.from("envelopes").select("id, status").eq("org_id", profile.org_id!),
      supabase.from("envelopes").select("id, signer_name, signer_email, status, created_at").eq("org_id", profile.org_id!).order("created_at", { ascending: false }).limit(5),
    ]);
    if (!rec.error && rec.data) setRecent(rec.data as RecentRow[]);
    if (templates.error || envelopes.error) return;
    const envs = envelopes.data || [];
    if (envs.some((e: any) => e.status === "completed" || e.status === "signed")) {
      import("@/lib/funnel-tracking").then((m) => m.reportFirstCompletedWaiver(profile.org_id!));
    }
    setStats({
      templates: templates.count || 0,
      sent: envs.length,
      completed: envs.filter((e: any) => e.status === "completed" || e.status === "signed").length,
      pending: envs.filter((e: any) => ["sent", "viewed"].includes(e.status)).length,
      expired: envs.filter((e: any) => e.status === "expired").length,
    });
    setStatsLoaded(true);
  }, [profile?.org_id]);

  // Owner-only: which marketing pages bring in signups
  useEffect(() => {
    if (!isAdmin) return;
    supabase.rpc("get_marketing_page_stats").then(({ data, error }) => {
      if (!error && data) setPageStats(data as PageStat[]);
    });
  }, [isAdmin]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  // After returning from Stripe checkout, make sure purchased credits land
  // even if the Stripe webhook never fired.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("checkout") !== "success") return;

    let cancelled = false;
    const reportPurchase = () => {
      import("@/lib/funnel-tracking").then((m) => m.reportCreditPurchase());
    };
    (async () => {
      for (let attempt = 0; attempt < 3 && !cancelled; attempt++) {
        try {
          const { data, error } = await supabase.functions.invoke("verify-purchase");
          if (error) throw error;
          if (data?.recovered > 0) {
            toast.success(data.message || "Credits added to your account.");
            await refreshWallet();
            reportPurchase();
            break;
          }
          if (attempt === 0) toast.success("Payment received. Updating your balance...");
          await refreshWallet();
          reportPurchase();
          break;
        } catch {
          await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
        }
      }
      if (!cancelled) {
        const url = new URL(window.location.href);
        url.searchParams.delete("checkout");
        window.history.replaceState({}, "", url.toString());
      }
    })();

    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Realtime: re-fetch stats when any envelope changes
  useEffect(() => {
    if (!profile?.org_id) return;
    const channel = supabase
      .channel("dashboard-envelopes")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "envelopes", filter: `org_id=eq.${profile.org_id}` },
        (payload) => {
          fetchStats();
          if (payload.eventType === "UPDATE" && (payload.new as any)?.status === "completed") {
            toast.success(`Waiver signed by ${(payload.new as any)?.signer_name || (payload.new as any)?.signer_email}`);
          }
        }
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [profile?.org_id, fetchStats]);

  const statCards = [
    { label: "Templates", value: stats.templates, icon: FileText, color: "text-primary" },
    { label: "Sent", value: stats.sent, icon: Mail, color: "text-primary" },
    { label: "Signed", value: stats.completed, icon: CheckCircle, color: "text-success" },
    { label: "Pending", value: stats.pending, icon: Clock, color: "text-warning" },
    { label: "Expired", value: stats.expired, icon: AlertTriangle, color: "text-destructive" },
  ];

  return (
    <DashboardLayout>
      <div className="animate-fade-in">
        <div className="mb-8">
          <h1 className="font-heading text-2xl font-bold">Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {profile?.org_id ? "Overview of your waiver operations" : "Set up your organization to get started"}
          </p>
        </div>

        {!profile?.org_id && (
          <Card className="mb-8 border-warning/50 bg-warning/5">
            <CardContent className="pt-6">
              <p className="text-sm">
                <strong>Setup required:</strong> Go to{" "}
                <a href="/settings" className="text-primary underline">Settings</a>{" "}
                to create your organization before you can create templates and envelopes.
              </p>
            </CardContent>
          </Card>
        )}

        {/* Credit balance warning */}
        {profile?.org_id && !walletLoading && (isPaused || isOverdraft || isLow) && (
          <Card className={`mb-6 ${isPaused ? "border-destructive/50 bg-destructive/5" : "border-warning/50 bg-warning/5"}`}>
            <CardContent className="pt-6 flex items-start gap-3">
              <AlertTriangle className={`h-5 w-5 shrink-0 mt-0.5 ${isPaused ? "text-destructive" : "text-warning"}`} />
              <div className="flex-1">
                <p className="text-sm font-medium">
                  {isPaused ? "Waiver collection is paused" : isOverdraft ? "Credit balance in overdraft" : "Credit balance is low"}
                </p>
                <p className="text-sm text-muted-foreground">
                  {isPaused
                    ? "You've reached the overdraft limit. Add credits to resume sending waivers."
                    : `You have ${credits} credits remaining.`}{" "}
                  <BuyCreditsLink />
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {/* New account with no waiver yet: one clear first step */}
        {profile?.org_id && statsLoaded && stats.templates === 0 && (
          <Card className="mb-6 border-primary/40 bg-primary/5">
            <CardContent className="pt-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-heading text-lg font-semibold">Create your first waiver in about two minutes</p>
                <p className="text-sm text-muted-foreground mt-1">
                  Tell us about your business and we'll write the waiver for you. You review it, then start collecting signatures.
                </p>
              </div>
              <Button asChild size="lg" className="h-12 gap-2 shrink-0">
                <Link to="/templates/new?ai=1"><Sparkles className="h-4 w-4" />Create my waiver</Link>
              </Button>
            </CardContent>
          </Card>
        )}

        {profile?.org_id && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
            <Button asChild size="lg" className="h-12"><Link to="/envelopes/new"><Send className="h-4 w-4 mr-2" />Send Waiver</Link></Button>
            <Button asChild size="lg" variant="outline" className="h-12"><Link to="/front-desk"><Tablet className="h-4 w-4 mr-2" />Front Desk</Link></Button>
            <Button asChild size="lg" variant="outline" className="h-12"><Link to="/check-in"><ScanLine className="h-4 w-4 mr-2" />Check In</Link></Button>
          </div>
        )}

        {/* Credit balance card + stat cards */}
        <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-5 mb-6">
          {profile?.org_id && (
            <Card className={`col-span-2 lg:col-span-1 ${
              isPaused ? "border-destructive/30" : isLow || isOverdraft ? "border-warning/30" : "border-primary/20"
            }`}>
              <CardHeader className="flex flex-row items-center justify-between pb-2 p-4 md:p-6 md:pb-2">
                <CardTitle className="text-xs md:text-sm font-medium text-muted-foreground">Credits</CardTitle>
                <Coins className="h-4 w-4 text-primary" />
              </CardHeader>
              <CardContent className="p-4 pt-0 md:p-6 md:pt-0">
                <div className="text-2xl md:text-3xl font-heading font-bold">{credits}</div>
                <div className="flex items-center gap-2 mt-1">
                  <Badge variant={status === "healthy" ? "default" : status === "paused" ? "destructive" : "secondary"} className="text-[10px]">
                    {status === "healthy" ? "Healthy" : status === "low" ? "Low" : status === "overdraft" ? "Overdraft" : "Paused"}
                  </Badge>
                  <span className="text-xs"><BuyCreditsLink className="text-primary hover:underline">Add more</BuyCreditsLink></span>
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-5">
          {statCards.map((s) => (
            <Card key={s.label}>
              <CardHeader className="flex flex-row items-center justify-between pb-2 p-4 md:p-6 md:pb-2">
                <CardTitle className="text-xs md:text-sm font-medium text-muted-foreground">{s.label}</CardTitle>
                <s.icon className={`h-4 w-4 ${s.color}`} />
              </CardHeader>
              <CardContent className="p-4 pt-0 md:p-6 md:pt-0">
                <div className="text-2xl md:text-3xl font-heading font-bold">{s.value}</div>
              </CardContent>
            </Card>
          ))}
        </div>

        {profile?.org_id && recent.length > 0 && (
          <Card className="mt-6">
            <CardHeader className="pb-2 flex flex-row items-center justify-between">
              <CardTitle className="text-base">Recent Waivers</CardTitle>
              <Link to="/envelopes" className="text-xs text-primary hover:underline">View all</Link>
            </CardHeader>
            <CardContent className="divide-y">
              {recent.map((r) => (
                <Link key={r.id} to={`/envelopes/${r.id}`} className="flex items-center justify-between gap-3 py-3 min-h-[44px] hover:bg-accent/50 -mx-2 px-2 rounded">
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{r.signer_name || r.signer_email || "Guest"}</p>
                    <p className="text-xs text-muted-foreground">{new Date(r.created_at).toLocaleString()}</p>
                  </div>
                  <Badge variant={r.status === "completed" || r.status === "signed" ? "default" : "secondary"} className="text-[10px] capitalize shrink-0">
                    {r.status === "completed" ? "signed" : r.status}
                  </Badge>
                </Link>
              ))}
            </CardContent>
          </Card>
        )}

        {/* Marketing page conversions (owner/admin only) */}
        {isAdmin && pageStats.length > 0 && (
          <Card className="mt-6">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Marketing Page Performance</CardTitle>
              <p className="text-xs text-muted-foreground">Views, signups, and conversion for each public page</p>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-muted-foreground">
                      <th className="py-2 pr-4 font-medium">Page</th>
                      <th className="py-2 pr-4 font-medium text-right">Views</th>
                      <th className="py-2 pr-4 font-medium text-right">Signups</th>
                      <th className="py-2 font-medium text-right">Conversion</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageStats.slice(0, 25).map((p) => (
                      <tr key={p.path} className="border-b last:border-0">
                        <td className="py-2 pr-4 font-mono text-xs break-all">{p.path}</td>
                        <td className="py-2 pr-4 text-right">{p.views}</td>
                        <td className="py-2 pr-4 text-right">{p.signups}</td>
                        <td className="py-2 text-right">
                          {p.views > 0 ? `${((p.signups / p.views) * 100).toFixed(1)}%` : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Help & Support section */}
        {profile?.org_id && (
          <Card className="mt-6">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Need Help?</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-3">
              <Button asChild variant="outline" size="sm">
                <a
                  href={`sms:+19092728096?body=${encodeURIComponent(
                    `Hi, I'm using Rental Waivers. My name is ${profile?.full_name || "a customer"} and I need some assistance today.`
                  )}`}
                >
                  <MessageSquare className="h-4 w-4 mr-2" />
                  Text Us
                </a>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link to="/credit-dispute">
                  <ReceiptText className="h-4 w-4 mr-2" />
                  Credit Dispute
                </Link>
              </Button>
            </CardContent>
          </Card>
        )}
      </div>
    </DashboardLayout>
  );
}
