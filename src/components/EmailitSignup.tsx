import { useEffect, useReducer } from "react";
import { useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { canLoadEmailit, EMAILIT_CONSENT_EVENT, EMAILIT_SIGNUP_FORM_TOKEN, saveEmailitChoice, showsEmailitSignup } from "@/lib/emailit";
import { isNativeApp } from "@/lib/platform";

/** Email signup on public marketing pages. Emailit fills the placeholder; it loads only after the visitor agrees. */
export function EmailitSignup() {
  const { pathname } = useLocation();
  const [, refresh] = useReducer(n => n + 1, 0);
  useEffect(() => {
    window.addEventListener(EMAILIT_CONSENT_EVENT, refresh);
    return () => window.removeEventListener(EMAILIT_CONSENT_EVENT, refresh);
  }, []);
  const native = isNativeApp();
  const privacySignal = Boolean((navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl);
  if (!showsEmailitSignup(pathname, native, privacySignal)) return null;
  const allowed = canLoadEmailit(pathname, native, privacySignal);
  return (
    <section aria-label="Email signup" className="border-b" data-testid="emailit-signup">
      <div className="container py-10">
        <div className="mx-auto w-full max-w-md">
          {allowed ? (
            <div data-emailit-form={EMAILIT_SIGNUP_FORM_TOKEN} className="min-h-[180px]" />
          ) : (
            <div className="text-center">
              <h2 className="font-heading text-lg font-bold tracking-tight">Get waiver tips and RentalWaivers updates</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Occasional emails for rental and activity businesses. Our signup form is provided by Emailit, which receives what you submit and remembers form activity in this browser.
              </p>
              <Button className="mt-4" onClick={() => saveEmailitChoice("granted")}>Show email signup</Button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
