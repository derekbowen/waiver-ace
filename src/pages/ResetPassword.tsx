import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useNoindex } from "@/hooks/useNoindex";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { KeyRound } from "lucide-react";
import logo from "@/assets/logo.png";
import { toast } from "sonner";
import { clearPasswordRecovery, hasPasswordRecovery, recoveryCallbackFailed } from "@/lib/password-recovery";

const ResetPassword = () => {
  useNoindex();
  const navigate = useNavigate();
  const location = useLocation();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(false);
  const [checked, setChecked] = useState(false);
  const [initialCallbackFailed] = useState(recoveryCallbackFailed);
  const callbackFailed = initialCallbackFailed || recoveryCallbackFailed();

  useEffect(() => {
    let active = true;
    let validation = 0;
    const validate = async () => {
      const attempt = ++validation;
      if (callbackFailed || recoveryCallbackFailed()) {
        clearPasswordRecovery();
        if (active) { setReady(false); setChecked(true); }
        return;
      }
      try {
        const { data, error } = await supabase.auth.getSession();
        const session = data.session;
        if (error || !hasPasswordRecovery(session) || !session) {
          if (active && attempt === validation) { setReady(false); setChecked(true); }
          return;
        }
        // Validate with the server, not the URL or browser's stored session alone.
        const result = await supabase.auth.getUser(session.access_token);
        if (active && attempt === validation) {
          setReady(!callbackFailed && !recoveryCallbackFailed() && !result.error && result.data.user?.id === session.user.id);
          setChecked(true);
        }
      } catch {
        if (active && attempt === validation) { setReady(false); setChecked(true); }
      }
    };
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") clearPasswordRecovery();
      // Auth calls must run outside the event callback's internal session lock.
      queueMicrotask(() => { if (active) void validate(); });
    });
    void validate();
    return () => { active = false; sub.subscription.unsubscribe(); };
  }, [callbackFailed, location.key, location.search, location.hash]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (callbackFailed || recoveryCallbackFailed()) {
      clearPasswordRecovery(); setReady(false); setChecked(true);
      return;
    }
    if (!ready) return;
    if (password.length < 6) return toast.error("Password must be at least 6 characters.");
    if (password !== confirm) return toast.error("Passwords don't match.");
    setLoading(true);
    try {
      const { data, error: sessionError } = await supabase.auth.getSession();
      const session = data.session;
      if (sessionError || !session || !hasPasswordRecovery(session) || recoveryCallbackFailed()) {
        setReady(false); setChecked(true);
        return toast.error("Request a new password reset link.");
      }
      const verified = await supabase.auth.getUser(session.access_token);
      if (verified.error || verified.data.user?.id !== session.user.id || recoveryCallbackFailed()) {
        clearPasswordRecovery(); setReady(false); setChecked(true);
        return toast.error("Request a new password reset link.");
      }
      const { error } = await supabase.auth.updateUser({ password });
      if (error) return toast.error(error.message);
      clearPasswordRecovery();
      toast.success("Password updated. You're signed in.");
      navigate("/dashboard");
    } catch {
      toast.error("Unable to update your password. Please try again.");
    } finally { setLoading(false); }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm animate-fade-in">
        <div className="mb-8 text-center">
          <img src={logo} alt="Rental Waivers" className="mx-auto mb-4 h-14 w-14 rounded-xl object-contain" />
          <h1 className="font-heading text-2xl font-bold">Set a new password</h1>
        </div>

        {ready && !callbackFailed ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="password">New password</Label>
              <Input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm">Confirm new password</Label>
              <Input id="confirm" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required minLength={6} />
            </div>
            <Button type="submit" className="w-full gap-2 min-h-11" disabled={loading}>
              <KeyRound className="h-4 w-4" />
              {loading ? "Saving..." : "Save new password"}
            </Button>
          </form>
        ) : checked ? (
          <div className="rounded-md border bg-muted/40 p-4 text-center text-sm">
            This reset link is invalid or has expired.{" "}
            <Link to="/forgot-password" className="text-primary hover:underline">Request a new one</Link>.
          </div>
        ) : (
          <p className="text-center text-sm text-muted-foreground">Checking your reset link...</p>
        )}
      </div>
    </div>
  );
};

export default ResetPassword;
