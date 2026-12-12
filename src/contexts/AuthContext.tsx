import { createContext, useContext, useEffect, useState, ReactNode, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { User, Session } from "@supabase/supabase-js";
import { getCreditStatus, type CreditStatus } from "@/lib/credit-packages";
import { ONBOARDING_START } from "../../supabase/functions/_shared/account-onboarding";

interface WalletState {
  credits: number;
  overdraftLimit: number;
  status: CreditStatus;
  autoRechargeEnabled: boolean;
  autoRechargeThreshold: number;
  autoRechargePackage: string | null;
  /** Whether the unlimited year can be bought (the backend supports it). */
  unlimitedAvailable: boolean;
  /** When the active unlimited year ends, or null. */
  unlimitedUntil: string | null;
  loading: boolean;
}

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  profile: { id: string; full_name: string | null; email: string | null; org_id: string | null; signup_source_path?: string | null } | null;
  roles: string[];
  wallet: WalletState;
  refreshWallet: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null, session: null, loading: true, profile: null, roles: [],
  wallet: { credits: 0, overdraftLimit: -10, status: "paused", autoRechargeEnabled: false, autoRechargeThreshold: 10, autoRechargePackage: null, unlimitedAvailable: false, unlimitedUntil: null, loading: true },
  refreshWallet: async () => {},
  signOut: async () => {},
});

export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<AuthContextType["profile"]>(null);
  const [roles, setRoles] = useState<string[]>([]);
  const [wallet, setWallet] = useState<WalletState>({
    credits: 0, overdraftLimit: -10, status: "paused", autoRechargeEnabled: false, autoRechargeThreshold: 10, autoRechargePackage: null, unlimitedAvailable: false, unlimitedUntil: null, loading: true,
  });

  const checkWallet = useCallback(async () => {
    try {
      const { data, error } = await supabase.functions.invoke("check-wallet");
      if (error) throw error;
      setWallet({
        credits: data.credits ?? 0,
        overdraftLimit: data.overdraft_limit ?? -10,
        // An active unlimited year covers waivers whatever the balance, so collection is never "paused".
        status: data.unlimited_until ? "healthy" : getCreditStatus(data.credits ?? 0),
        unlimitedAvailable: data.unlimited_available === true,
        unlimitedUntil: data.unlimited_until ?? null,
        autoRechargeEnabled: data.auto_recharge_enabled ?? false,
        autoRechargeThreshold: data.auto_recharge_threshold ?? 10,
        autoRechargePackage: data.auto_recharge_package ?? null,
        loading: false,
      });
    } catch {
      setWallet(prev => ({ ...prev, loading: false }));
    }
  }, []);

  useEffect(() => {
    const {
      data: { subscription: authSub },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      setUser(nextSession?.user ?? null);

      if (nextSession?.user) {
        setTimeout(() => {
          fetchProfile(nextSession.user.id);
          fetchRoles(nextSession.user.id);
          checkWallet();
        }, 0);
      } else {
        setProfile(null);
        setRoles([]);
        setWallet({ credits: 0, overdraftLimit: -10, status: "paused", autoRechargeEnabled: false, autoRechargeThreshold: 10, autoRechargePackage: null, unlimitedAvailable: false, unlimitedUntil: null, loading: false });
      }

      setLoading(false);
    });

    return () => authSub.unsubscribe();
  }, [checkWallet]);

  // Refresh wallet when the tab regains focus (max once per 60s) and every 5 min while visible
  useEffect(() => {
    if (!user) return;
    let last = Date.now();
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - last < 60000) return;
      last = Date.now();
      checkWallet();
    };
    const interval = setInterval(refresh, 300000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [user, checkWallet]);

  const fetchProfile = async (userId: string) => {
    const { data, error } = await supabase
      .from("profiles")
      .select("id, full_name, email, org_id, signup_source_path")
      .eq("user_id", userId)
      .single();
    if (!error) {
      setProfile(data);
      // The server verifies identity and administrator membership. Retry even when
      // first setup created the business but failed before recording enrollment.
      supabase.auth.getUser().then(({ data: auth }) => {
        if (data?.org_id && auth.user && Date.parse(auth.user.created_at) >= Date.parse(ONBOARDING_START) &&
          !auth.user.app_metadata?.rw_onboarding?.completed_at) {
          supabase.functions.invoke("account-onboarding", { body: {} }).catch(() => {});
        }
      });
      // Attribute the signup to the marketing page that first brought them in
      import("@/lib/page-tracking").then(({ attributeSignupSource }) =>
        attributeSignupSource(userId, (data as any)?.signup_source_path)
      );
      // Count brand-new accounts as a Google Ads signup (once, consent-aware)
      supabase.auth.getSession().then(({ data: s }) => {
        const createdAt = s.session?.user?.created_at;
        const sessionUser = s.session?.user;
        if (sessionUser) import("@/lib/funnel-tracking").then((m) => m.completeAuthTracking(sessionUser));
        import("@/lib/google-ads").then(({ reportSignupConversion }) =>
          reportSignupConversion(userId, createdAt)
        );
      });
    }
  };

  const fetchRoles = async (userId: string) => {
    const { data, error } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);
    if (!error) setRoles(data?.map((r: any) => r.role) ?? []);
  };

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  return (
    <AuthContext.Provider value={{ user, session, loading, profile, roles, wallet, refreshWallet: checkWallet, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}
