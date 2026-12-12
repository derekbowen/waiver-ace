import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import logo from "@/assets/logo.png";
import {
  FileText,
  Mail,
  FileCheck,
  Settings,
  LayoutDashboard,
  LogOut,
  Key,
  Webhook,
  CreditCard,
  BarChart3,
  Users,
  Moon,
  Sun,
  MoreHorizontal,
  ChevronRight,
  Zap,
  HelpCircle,
  FileSearch,
  FolderOpen,
  FileSignature,
  ScrollText,
  BarChart,
  Bot,
  QrCode,
  ScanLine,
  Tablet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isNativeIOS } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { useTheme } from "@/hooks/useTheme";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

const navItems = [
{ label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
{ label: "Templates", href: "/templates", icon: FileText },
{ label: "Sent Waivers", href: "/envelopes", icon: Mail },
{ label: "Signed Waivers", href: "/signed-waivers", icon: FileCheck },
{ label: "QR Codes", href: "/qr-codes", icon: QrCode },
{ label: "Check In", href: "/check-in", icon: ScanLine },
{ label: "Front Desk", href: "/front-desk", icon: Tablet },
{ label: "Contracts", href: "/contract-scanner", icon: FileSearch },
{ label: "Listing Analyzer", href: "/listing-analyzer", icon: BarChart },
{ label: "Documents", href: "/documents", icon: FolderOpen },
{ label: "E-Signatures", href: "/esignatures", icon: FileSignature },
{ label: "Analytics", href: "/analytics", icon: BarChart3 },
{ label: "Audit Log", href: "/audit-log", icon: ScrollText },
{ label: "Team", href: "/settings/team", icon: Users },
{ label: "API Keys", href: "/settings/api-keys", icon: Key },
{ label: "Agent Access", href: "/settings/agents", icon: Bot },
{ label: "CRM", href: "/admin/crm", icon: Users },
{ label: "Webhooks", href: "/settings/webhooks", icon: Webhook },
{ label: "Integrations", href: "/settings/integrations", icon: Zap },
{ label: "Pricing", href: "/pricing", icon: CreditCard },
{ label: "Help", href: "/docs", icon: HelpCircle },
{ label: "Settings", href: "/settings", icon: Settings }];


const navGroups = [
  { label: "Workspace", paths: ["/dashboard"] },
  { label: "Waivers & signing", paths: ["/envelopes", "/signed-waivers", "/esignatures", "/templates"] },
  { label: "Guest arrival", paths: ["/qr-codes", "/check-in", "/front-desk"] },
  { label: "Business tools", paths: ["/documents", "/contract-scanner", "/listing-analyzer", "/analytics", "/audit-log"] },
  { label: "Account & connections", paths: ["/settings/team", "/settings/integrations", "/settings/api-keys", "/settings/agents", "/settings/webhooks", "/pricing", "/docs", "/settings"] },
  { label: "Owner workspace", paths: ["/admin/crm"] },
];
const mobilePaths = ["/dashboard", "/envelopes", "/signed-waivers", "/esignatures"];
const mobileTabItems = mobilePaths.map(path => navItems.find(item => item.href === path)!);

export function DashboardLayout({ children }: {children: React.ReactNode;}) {
  const location = useLocation();
  const { profile, signOut, user } = useAuth();
  const [crmAllowed, setCrmAllowed] = useState(false);
  useEffect(() => {
    setCrmAllowed(false);
    if (!user) return;
    let active = true;
    void supabase.rpc('is_crm_admin').then(({ data, error }) => { if (active) setCrmAllowed(!error && data === true); });
    return () => { active = false; };
  }, [user?.id]);
  // Navigation stays discoverable; the signing service still enforces organization rollout.
  const allowed = (item: { href: string }) => (item.href !== '/admin/crm' || crmAllowed) && (!isNativeIOS() || item.href !== '/pricing');
  const visibleGroups = navGroups.map(group => ({ ...group, items: group.paths.map(path => navItems.find(item => item.href === path)!).filter(allowed) })).filter(group => group.items.length > 0);
  const navigate = useNavigate();
  const { theme, toggle } = useTheme();
  const [moreOpen, setMoreOpen] = useState(false);

  const handleSignOut = async () => {
    await signOut();
    let appMode = false;
    try { appMode = localStorage.getItem("rw_app_mode") === "1"; } catch { /* ignore */ }
    navigate(appMode ? "/app" : "/login");
  };

  const isMoreActive = navItems.filter(item => !mobilePaths.includes(item.href) && allowed(item)).some(
    (item) => location.pathname === item.href || location.pathname.startsWith(item.href + "/")
  );

  // Find the current page title for the mobile header
  const currentPage = navItems.find(
    (item) => location.pathname === item.href || location.pathname.startsWith(item.href + "/")
  );

  return (
    <div className="flex min-h-screen">
      {/* Desktop Sidebar — hidden on mobile */}
      <aside className="fixed inset-y-0 left-0 z-50 hidden md:flex w-64 flex-col border-r bg-card">
        <div className="flex h-16 items-center gap-2 border-b px-6">
          <img src={logo} alt="Rental Waivers" className="h-8 w-8" />
          <span className="font-heading text-lg font-bold tracking-tight">RentalWaivers.com</span>
        </div>

        <nav aria-label="Account navigation" className="flex-1 space-y-5 overflow-y-auto p-4">
          {visibleGroups.map(group => (
            <section key={group.label}>
              <h2 className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{group.label}</h2>
              <div className="space-y-1">
                {group.items.map(item => {
                  const isActive = location.pathname === item.href || location.pathname.startsWith(item.href + "/");
                  return <Link key={item.href} to={item.href} aria-current={isActive ? "page" : undefined} className={cn("flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors", isActive ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-accent hover:text-foreground")}>
                    <item.icon className="h-4 w-4 shrink-0" />{item.label}
                  </Link>;
                })}
              </div>
            </section>
          ))}
        </nav>

        <div className="border-t p-4">
          <div className="mb-3 px-3">
            <p className="text-sm font-medium truncate">{profile?.full_name || profile?.email || "User"}</p>
            <p className="text-xs text-muted-foreground truncate">{profile?.email}</p>
          </div>
          <div className="flex gap-1">
            <Button variant="ghost" size="sm" className="flex-1 justify-start gap-2" onClick={handleSignOut}>
              <LogOut className="h-4 w-4" />
              Sign out
            </Button>
            <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={toggle} aria-label="Toggle dark mode" title="Toggle dark mode">
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
          </div>
        </div>
      </aside>

      {/* ── Mobile Header ── */}
      <header className="fixed top-0 inset-x-0 z-40 md:hidden flex items-center justify-between border-b bg-card px-4 gpu-fixed" style={{ paddingTop: "env(safe-area-inset-top, 0px)", height: "calc(3rem + env(safe-area-inset-top, 0px))" }}>
        <div className="flex items-center gap-2 min-w-0">
          <img src={logo} alt="Rental Waivers" className="h-6 w-6 shrink-0" />
          <span className="font-heading text-base font-bold tracking-tight truncate">
            {currentPage?.label || "Rental Waivers"}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={toggle} aria-label="Toggle dark mode">
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>
        </div>
      </header>

      {/* Main content */}
      <main className="md:ml-64 flex-1 flex flex-col min-h-screen min-w-0 overflow-x-hidden">
        <div className="flex-1 p-4 pt-[calc(4rem+env(safe-area-inset-top,0px))] pb-[calc(6rem+env(safe-area-inset-bottom,0px))] md:p-8 md:pt-8 md:pb-8">
          {children}
        </div>
        <div className="hidden md:block text-center py-4 text-xs text-muted-foreground">
          &copy; {new Date().getFullYear()} Rental Waivers &mdash; a product of 10,000 Solutions LLC &middot; <Link to="/privacy" className="underline hover:text-foreground">Privacy Policy</Link> &middot; <Link to="/terms" className="underline hover:text-foreground">Terms of Service</Link>
        </div>
      </main>

      {/* ── Mobile Bottom Tab Bar ── */}
      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
      <nav aria-label="Mobile shortcuts"
        className="fixed bottom-0 inset-x-0 z-40 md:hidden border-t bg-card gpu-fixed"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
      >
        <div className="flex items-stretch h-14">
          {mobileTabItems.map((item) => {
            const isActive = location.pathname === item.href || location.pathname.startsWith(item.href + "/");
            return (
              <Link
                key={item.href}
                to={item.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors",
                  isActive ? "text-primary" : "text-muted-foreground active:text-foreground"
                )}>
                <item.icon className={cn("h-5 w-5 shrink-0", isActive && "stroke-[2.5px]")} />
                <span className="leading-none">{item.href === "/esignatures" ? "Signatures" : item.label.replace(" Waivers", "")}</span>
              </Link>);
          })}

          {/* More tab */}
          <SheetTrigger asChild><button
            aria-label="Open account menu"
            className={cn(
              "flex flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors",
              isMoreActive || moreOpen ? "text-primary" : "text-muted-foreground active:text-foreground"
            )}>
            <MoreHorizontal className={cn("h-5 w-5 shrink-0", (isMoreActive || moreOpen) && "stroke-[2.5px]")} />
            <span className="leading-none">Menu</span>
          </button></SheetTrigger>
        </div>
      </nav>
      <SheetContent side="bottom" className="md:hidden max-h-[85dvh] overflow-y-auto rounded-t-2xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
        <SheetTitle className="font-heading text-xl">Your workspace</SheetTitle>
        <SheetDescription className="mt-1 mb-5">Waivers, signing tools and account settings.</SheetDescription>
        <nav aria-label="Account menu" className="space-y-5">
          {visibleGroups.map(group => <section key={group.label}>
            <h2 className="mb-2 px-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{group.label}</h2>
            <div className="grid grid-cols-2 gap-2">
              {group.items.map(item => {
                const isActive = location.pathname === item.href || location.pathname.startsWith(item.href + "/");
                return <Link key={item.href} to={item.href} onClick={() => setMoreOpen(false)} aria-current={isActive ? "page" : undefined} className={cn("flex min-h-12 items-center gap-2 rounded-xl border px-3 py-3 text-xs font-medium", isActive ? "border-primary/20 bg-primary/10 text-primary" : "border-border text-foreground active:bg-accent")}>
                  <item.icon className="h-4 w-4 shrink-0" /><span className="flex-1">{item.label}</span><ChevronRight className="h-3 w-3 shrink-0 text-muted-foreground" />
                </Link>;
              })}
            </div>
          </section>)}
        </nav>
        <div className="mt-5 border-t pt-4">
          <p className="truncate text-sm font-medium">{profile?.full_name || profile?.email || "User"}</p>
          <p className="truncate text-xs text-muted-foreground">{profile?.email}</p>
          <div className="mt-3 flex gap-4 text-xs text-muted-foreground">
            <Link to="/privacy" onClick={() => setMoreOpen(false)} className="underline">Privacy Policy</Link>
            <Link to="/terms" onClick={() => setMoreOpen(false)} className="underline">Terms of Service</Link>
          </div>
          <Button variant="ghost" className="mt-2 w-full justify-start gap-2 text-destructive" onClick={handleSignOut}><LogOut className="h-4 w-4" />Sign out</Button>
        </div>
      </SheetContent>
      </Sheet>
    </div>);

}