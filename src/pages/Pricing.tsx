import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { DashboardLayout } from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { CheckCircle, Loader2, Coins, AlertTriangle, Zap, ShieldCheck, Archive } from "lucide-react";
import { toast } from "sonner";
import { CREDIT_PACKAGES, UNLIMITED_YEAR_OFFER, getCreditStatus, type PackageId } from "@/lib/credit-packages";
import { CreditTransactionHistory } from "@/components/CreditTransactionHistory";
import { isNativeIOS } from "@/lib/platform";

export default function Pricing() {
  const { user, wallet, refreshWallet, profile } = useAuth();
  const navigate = useNavigate();
  const [loadingPkg, setLoadingPkg] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const iosApp = isNativeIOS();

  const unlimitedEnds = wallet.unlimitedUntil
    ? new Date(wallet.unlimitedUntil).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })
    : null;

  const handleCheckout = async (packageId: string) => {
    if (!user) {
      navigate("/login");
      return;
    }

    setLoadingPkg(packageId);
    try {
      const { data, error } = await supabase.functions.invoke("create-checkout", {
        body: packageId === UNLIMITED_YEAR_OFFER.id ? { plan: UNLIMITED_YEAR_OFFER.id } : { packageId },
      });
      if (error) throw error;
      if (!data?.url) throw new Error("Checkout could not be started. Please try again.");
      // Same-tab redirect: opening a new tab after an await is blocked by most
      // popup blockers, which made the button look dead.
      window.location.href = data.url;
    } catch (err: any) {
      toast.error(err.message || "Failed to start checkout");
      setLoadingPkg(null);
    }
  };

  const handleAutoRechargeToggle = async (enabled: boolean) => {
    if (!profile?.org_id) return;
    try {
      const { error } = await supabase
        .from("wallets")
        .update({ auto_recharge_enabled: enabled })
        .eq("org_id", profile.org_id);
      if (error) throw error;
      await refreshWallet();
      toast.success(enabled ? "Auto-recharge enabled" : "Auto-recharge disabled");
    } catch (err: any) {
      toast.error(err.message || "Failed to update auto-recharge");
    }
  };

  const handleAutoRechargeSettings = async (field: string, value: any) => {
    if (!profile?.org_id) return;
    try {
      const { error } = await supabase
        .from("wallets")
        .update({ [field]: value })
        .eq("org_id", profile.org_id);
      if (error) throw error;
      await refreshWallet();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const status = wallet.status;

  if (iosApp) {
    return (
      <DashboardLayout>
        <h1 className="font-heading text-2xl font-bold mb-4">Credit Balance</h1>
        <p className="text-lg mb-2">{wallet.credits} credits</p>
        <p className="text-sm text-muted-foreground mb-4">Contact your account administrator for account assistance.</p>
        <Button variant="outline" onClick={refreshWallet}>Refresh credit balance</Button>
        <div className="mt-6"><CreditTransactionHistory /></div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="animate-fade-in max-w-5xl mx-auto">
        <div className="mb-8 text-center">
          <h1 className="font-heading text-3xl font-bold">Simple Waiver Credits</h1>
          <p className="text-muted-foreground mt-2">
            No monthly subscription. Only pay for the waivers you actually use.
          </p>
        </div>

        {/* Current balance */}
        {user && !wallet.loading && (
          <Card className={`mb-8 ${
            status === "paused" ? "border-destructive/50 bg-destructive/5" :
            status === "overdraft" ? "border-warning/50 bg-warning/5" :
            status === "low" ? "border-warning/50 bg-warning/5" :
            "border-primary/20 bg-primary/5"
          }`}>
            <CardContent className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <Coins className="h-8 w-8 text-primary" />
                <div>
                  <p className="text-2xl font-heading font-bold">{wallet.credits} credits</p>
                  <p className="text-sm text-muted-foreground">
                    {status === "healthy" && (unlimitedEnds ? `Unlimited year active until ${unlimitedEnds}.` : "You're all set.")}
                    {status === "low" && "Running low — consider adding more credits."}
                    {status === "overdraft" && "You've gone into overdraft. Add credits soon."}
                    {status === "paused" && "Waiver collection is paused. Add credits to continue."}
                  </p>
                </div>
              </div>
              <Badge variant={
                status === "healthy" ? "default" :
                status === "paused" ? "destructive" : "secondary"
              } className="text-xs">
                {status === "healthy" ? "Healthy" :
                 status === "low" ? "Low Balance" :
                 status === "overdraft" ? "Overdraft" : "Paused"}
              </Badge>
            </CardContent>
          </Card>
        )}

        {status === "paused" && (
          <Card className="mb-6 border-destructive/50 bg-destructive/5">
            <CardContent className="pt-6 flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium">Waiver collection is paused</p>
                <p className="text-sm text-muted-foreground">
                  Your credit balance has reached the overdraft limit (-10). Purchase credits below to resume collecting signatures.
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Credit packages */}
        <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 mb-8">
          {CREDIT_PACKAGES.map((pkg) => (
            <Card key={pkg.id} className={`relative flex flex-col ${pkg.popular ? "border-primary shadow-lg ring-2 ring-primary/20" : ""}`}>
              {pkg.popular && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                  <Badge className="bg-primary text-primary-foreground">Best Value</Badge>
                </div>
              )}
              <CardHeader className="text-center pb-2">
                <CardTitle className="font-heading text-lg">{pkg.credits.toLocaleString()} Credits</CardTitle>
                {pkg.label && <CardDescription className="min-h-[20px] text-xs">{pkg.label}</CardDescription>}
                <div className="mt-3">
                  <span className="text-3xl font-bold">${pkg.price}</span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {pkg.perWaiver}/waiver
                </p>
              </CardHeader>
              <CardContent className="flex-1 pt-0">
                <ul className="space-y-2 text-xs text-muted-foreground">
                  <li className="flex items-center gap-1.5"><CheckCircle className="h-3 w-3 text-primary" /> One-time purchase</li>
                  <li className="flex items-center gap-1.5"><CheckCircle className="h-3 w-3 text-primary" /> Never expires</li>
                  <li className="flex items-center gap-1.5"><CheckCircle className="h-3 w-3 text-primary" /> Premium features available</li>
                </ul>
              </CardContent>
              <CardFooter>
                {iosApp ? (
                  <p className="text-xs text-muted-foreground text-center w-full">
                    Add credits at rentalwaivers.com
                  </p>
                ) : (
                  <Button
                    className="w-full"
                    variant={pkg.popular ? "default" : "outline"}
                    onClick={() => handleCheckout(pkg.id)}
                    disabled={!!loadingPkg}
                    size="sm"
                  >
                    {loadingPkg === pkg.id ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                    Buy Credits
                  </Button>
                )}
              </CardFooter>
            </Card>
          ))}
        </div>

        {(wallet.unlimitedAvailable || unlimitedEnds) && (
          <Card className="mb-8 border-primary/40" data-testid="unlimited-year">
            <CardContent className="pt-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-heading text-lg font-bold">Unlimited year — ${UNLIMITED_YEAR_OFFER.price.toLocaleString("en-US")}</p>
                <p className="text-sm text-muted-foreground mt-1">
                  Unlimited signed waivers and E-Signatures for {UNLIMITED_YEAR_OFFER.days} days. One payment, no renewal.
                  AI tools still use credits, and your credit balance stays yours.
                </p>
                {unlimitedEnds && (
                  <p className="text-sm font-medium text-primary mt-2">Active until {unlimitedEnds}</p>
                )}
              </div>
              {wallet.unlimitedAvailable && (
                <Button
                  className="min-h-11 shrink-0"
                  onClick={() => handleCheckout(UNLIMITED_YEAR_OFFER.id)}
                  disabled={!!loadingPkg}
                >
                  {loadingPkg === UNLIMITED_YEAR_OFFER.id ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                  {unlimitedEnds ? "Add another year" : "Get unlimited year"}
                </Button>
              )}
            </CardContent>
          </Card>
        )}

        <p className="mb-8 text-sm text-muted-foreground">Waiver storage, search, exports, and PDF downloads are always free.</p>

        {/* Auto-recharge */}
        {user && profile?.org_id && (
          <Card className="mb-8">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Zap className="h-4 w-4 text-primary" />
                Auto-Recharge
              </CardTitle>
              <CardDescription>
                Automatically purchase more credits when your balance gets low
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between rounded-lg border p-4">
                <div className="space-y-0.5">
                  <Label htmlFor="auto-recharge" className="text-sm font-medium">Enable Auto-Recharge</Label>
                  <p className="text-xs text-muted-foreground">
                    We'll charge your saved payment method when credits drop below the threshold
                  </p>
                </div>
                <Switch
                  id="auto-recharge"
                  checked={wallet.autoRechargeEnabled}
                  onCheckedChange={handleAutoRechargeToggle}
                />
              </div>

              {wallet.autoRechargeEnabled && (
                <div className="grid gap-4 sm:grid-cols-2 pl-4 border-l-2 border-primary/20">
                  <div className="space-y-2">
                    <Label className="text-sm">Recharge when credits drop below</Label>
                    <Input
                      type="number"
                      min={1}
                      max={100}
                      value={wallet.autoRechargeThreshold}
                      onChange={(e) => handleAutoRechargeSettings("auto_recharge_threshold", Number(e.target.value))}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-sm">Package to auto-purchase</Label>
                    <Select
                      value={wallet.autoRechargePackage || "pkg_200"}
                      onValueChange={(v) => handleAutoRechargeSettings("auto_recharge_package", v)}
                    >
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {CREDIT_PACKAGES.filter((pkg) => pkg.autoRecharge).map((pkg) => (
                          <SelectItem key={pkg.id} value={pkg.id}>
                            {pkg.credits.toLocaleString()} credits — ${pkg.price}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Transaction History */}
        {user && profile?.org_id && (
          <div className="mb-8">
            <CreditTransactionHistory />
          </div>
        )}

        <div className="text-center space-y-3">
          <p className="text-sm text-muted-foreground">
            Credits are deducted only when a waiver is completed. Drafts and unsigned waivers use no standard credits. Base cost is 1 credit per completed signer. Premium features add +1 credit each: branded waivers, photo capture, and safety videos. Your account can go up to -10 credits before sending is paused.
          </p>
          <div className="flex items-center justify-center gap-3">
            <Button variant="ghost" size="sm" onClick={refreshWallet}>
              Refresh credit balance
            </Button>
            {user && (
              <Button
                variant="outline"
                size="sm"
                disabled={verifying}
                onClick={async () => {
                  setVerifying(true);
                  try {
                    const { data, error } = await supabase.functions.invoke("verify-purchase");
                    if (error) throw error;
                    if (data?.recovered > 0) {
                      toast.success(data.message);
                      await refreshWallet();
                    } else {
                      toast.info(data?.message || "All purchases are accounted for.");
                    }
                  } catch (err: any) {
                    toast.error(err.message || "Failed to verify purchases");
                  } finally {
                    setVerifying(false);
                  }
                }}
              >
                {verifying ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <ShieldCheck className="h-4 w-4 mr-2" />}
                Verify Purchase
              </Button>
            )}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
