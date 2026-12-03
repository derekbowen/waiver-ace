import { useState, useEffect, useRef } from "react";
import { useNoindex } from "@/hooks/useNoindex";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { MailCheck, ShieldCheck } from "lucide-react";
import logo from "@/assets/logo.png";
import { toast } from "sonner";
import { SIGNUP_CREDITS } from "@/lib/credit-packages";
import { campaignFields, captureAttribution, isSignupLocation } from "@/lib/signup-attribution";
import { markOAuthPending, reportSignupStarted } from "@/lib/funnel-tracking";

export default function Login() {
  useNoindex();
  const location = useLocation();
  // The address decides the form: /signup (or the older ?mode=signup) registers, /login signs in.
  const isSignUp = isSignupLocation(location.pathname, location.search);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [appleLoading, setAppleLoading] = useState(false);
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [resendFeedback, setResendFeedback] = useState<{ error: boolean; text: string } | null>(null);
  const [resending, setResending] = useState(false);
  const resendBusy = useRef(false);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const cooldown = Math.max(0, Math.ceil((resendAt - now) / 1000));

  useEffect(() => {
    if (!confirmationEmail) return;
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [confirmationEmail]);

  const showConfirmation = (address: string) => {
    setConfirmationEmail(address);
    setPassword("");
    setResendFeedback(null);
    const time = Date.now();
    setNow(time);
    setResendAt(time + 60000);
  };

  /** Switch between the two forms while keeping referral, campaign and return parameters. */
  const switchMode = (toSignUp: boolean, replace = false) => {
    const params = new URLSearchParams(location.search);
    params.delete("mode");
    const query = params.toString();
    navigate({ pathname: toSignUp ? "/signup" : "/login", search: query ? `?${query}` : "" }, { replace });
  };

  // Preserve a same-origin return path (used by the OAuth consent flow).
  const rawNext = searchParams.get("next");
  const nextPath = rawNext && /^\/(?!\/)/.test(rawNext) ? rawNext : null;
  const returnUrl = nextPath ? window.location.origin + nextPath : window.location.origin;

  // Already signed in (e.g. returning from Google/Apple): skip the form.
  const { user, loading: authLoading } = useAuth();
  useEffect(() => {
    if (!authLoading && user) navigate(nextPath ?? "/dashboard", { replace: true });
  }, [authLoading, user, nextPath, navigate]);

  // Capture referral code from URL (?ref=CODE) and persist in sessionStorage
  useEffect(() => {
    captureAttribution(location.search, location.pathname);
    // Referral links always open the registration form.
    if (searchParams.get("ref") && !isSignUp) switchMode(true, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, isSignUp]);

  // Signup initiation
  useEffect(() => {
    if (isSignUp) reportSignupStarted();
  }, [isSignUp]);

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);
    try {
      // Reported as a registration or a sign-in once the session comes back.
      markOAuthPending("google");
      const { error } = await lovable.auth.signInWithOAuth("google", {
        redirect_uri: returnUrl,
      });
      if (error) throw error;
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleAppleSignIn = async () => {
    setAppleLoading(true);
    try {
      // Reported as a registration or a sign-in once the session comes back.
      markOAuthPending("apple");
      const { error } = await lovable.auth.signInWithOAuth("apple", {
        redirect_uri: returnUrl,
      });
      if (error) throw error;
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setAppleLoading(false);
    }
  };

  const handleResendConfirmation = async () => {
    if (!confirmationEmail || resendBusy.current || Date.now() < resendAt) return;
    resendBusy.current = true;
    setResending(true);
    setResendFeedback(null);
    const time = Date.now();
    setNow(time);
    setResendAt(time + 60000);
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: confirmationEmail,
        options: { emailRedirectTo: window.location.origin },
      });
      if (error) throw error;
      setResendFeedback({ error: false, text: "Confirmation email requested. Check your inbox and spam or junk folder." });
    } catch (err: any) {
      setResendFeedback({ error: true, text: err.message || "Unable to resend. Please try again shortly." });
    } finally {
      resendBusy.current = false;
      setResending(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (isSignUp) {
        const attribution = campaignFields();
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              full_name: fullName,
              ...(Object.keys(attribution).length ? { signup_attribution: attribution } : {}),
            },
            emailRedirectTo: returnUrl,
          },
        });
        if (error) throw error;
        // An address that already has an account comes back with no identities.
        if (data.user && data.user.identities?.length === 0) {
          toast.error("An account with this email already exists. Sign in instead.");
          switchMode(false);
          return;
        }
        import("@/lib/gtm-events").then(({ trackSignUp }) => trackSignUp("email", attribution));
        if (!data.session) showConfirmation(email.trim());
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          if (error.message === "Email not confirmed") {
            showConfirmation(email.trim());
            return;
          }
          throw error;
        }
        import("@/lib/gtm-events").then(({ trackSignIn }) => trackSignIn("email"));
        navigate(nextPath ?? "/dashboard");
      }
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm animate-fade-in">
        <div className="mb-8 text-center">
          <img src={logo} alt="Rental Waivers" className="mx-auto mb-4 h-14 w-14 rounded-xl object-contain" />
          <h1 className="font-heading text-2xl font-bold">
            {confirmationEmail ? "Check your email" : isSignUp ? "Create your free account" : "Welcome back"}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {confirmationEmail ? "Confirm your email to continue." : isSignUp
              ? `${SIGNUP_CREDITS} free waiver credits included. No credit card required.`
              : "Sign in to Rental Waivers"}
          </p>
        </div>

        {confirmationEmail ? (
          <div className="space-y-4 text-center">
            <MailCheck className="mx-auto h-9 w-9 text-primary" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">Your account needs email confirmation. Look for the confirmation link sent to:</p>
            <p className="break-all font-medium">{confirmationEmail}</p>
            <p className="text-sm text-muted-foreground">Check your inbox and spam or junk folder, then open the confirmation link. If it hasn't arrived, you can request another email below.</p>
            <Button type="button" variant="outline" className="w-full min-h-11" onClick={handleResendConfirmation} disabled={resending || cooldown > 0}>
              {resending ? "Sending..." : cooldown > 0 ? `Resend available in ${cooldown}s` : "Resend confirmation email"}
            </Button>
            {resendFeedback && <p role={resendFeedback.error ? "alert" : "status"} className={resendFeedback.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{resendFeedback.text}</p>}
            <Button type="button" variant="link" onClick={() => { setConfirmationEmail(null); setResendFeedback(null); switchMode(true); }}>Change email / Back to signup</Button>
          </div>
        ) : (<>
        <form onSubmit={handleSubmit} className="space-y-4">
          {isSignUp && (
            <div className="space-y-2">
              <Label htmlFor="name">Full name</Label>
              <Input id="name" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="password">Password</Label>
              {!isSignUp && (
                <a href="/forgot-password" className="text-sm text-primary hover:underline py-2">
                  Forgot password?
                </a>
              )}
            </div>
            <Input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} />
          </div>
          <Button type="submit" className="w-full gap-2" disabled={loading}>
            <ShieldCheck className="h-4 w-4" />
            {loading ? "Loading..." : isSignUp ? "Create account" : "Sign in"}
          </Button>

        </form>
        </>)}

        <div className="my-6 flex items-center gap-3">
          <Separator className="flex-1" />
          <span className="text-xs text-muted-foreground">OR</span>
          <Separator className="flex-1" />
        </div>

        <Button
          variant="outline"
          className="w-full gap-2"
          onClick={handleGoogleSignIn}
          disabled={googleLoading}
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24">
            <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
            <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
            <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
            <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
          </svg>
          {googleLoading ? "Connecting..." : "Continue with Google"}
        </Button>

        <Button
          variant="outline"
          className="mt-3 w-full gap-2"
          onClick={handleAppleSignIn}
          disabled={appleLoading}
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
            <path d="M17.05 20.28c-.98.95-2.05.88-3.08.4-1.09-.5-2.08-.48-3.24 0-1.44.62-2.2.44-3.06-.4C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z"/>
          </svg>
          {appleLoading ? "Connecting..." : "Continue with Apple"}
        </Button>

        {!confirmationEmail && <p className="mt-6 text-center text-sm text-muted-foreground">
          {isSignUp ? "Already have an account?" : "Don't have an account?"}{" "}
          <Button type="button" variant="link" onClick={() => switchMode(!isSignUp)} className="h-auto p-0">
            {isSignUp ? "Sign in" : "Sign up"}
          </Button>
        </p>}
        <p className="mt-4 text-center text-xs text-muted-foreground">
          By continuing you agree to our{" "}
          <a href="/terms" className="underline">Terms of Service</a> and{" "}
          <a href="/privacy" className="underline">Privacy Policy</a>.
        </p>
      </div>
    </div>
  );
}
