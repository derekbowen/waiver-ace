import { useEffect, useReducer, useState } from "react";
import { useLocation } from "react-router-dom";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SignupForm } from "@/components/SignupForm";
import { useAuth } from "@/contexts/AuthContext";
import { EMAILIT_CONSENT_EVENT, SIGNUP_POPUP_DELAY_MS, emailitChoice, rememberSignupPopup, showsEmailitSignup, signupPopupDue, signupPopupState } from "@/lib/emailit";
import { isNativeApp } from "@/lib/platform";

/** Email signup popup for public marketing pages; the rules for when it appears live in src/lib/emailit.ts. */
export function SignupPopup() {
  const { pathname } = useLocation();
  const { user, loading } = useAuth();
  const [open, setOpen] = useState(false);
  const [, refresh] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    window.addEventListener(EMAILIT_CONSENT_EVENT, refresh);
    return () => window.removeEventListener(EMAILIT_CONSENT_EVENT, refresh);
  }, []);

  const due = !loading && signupPopupDue({
    path: pathname,
    native: isNativeApp(),
    privacySignal: Boolean((navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl),
    signedIn: Boolean(user),
    cookieAnswered: emailitChoice() !== null,
    stored: signupPopupState(),
    now: Date.now(),
  });

  // Once shown it is no longer "due", so being open is tracked on its own; it closes itself only when
  // the visitor moves to a page where it does not belong or signs in.
  const belongs = showsEmailitSignup(pathname, isNativeApp(), false) && !user;
  useEffect(() => { if (!belongs) setOpen(false); }, [belongs]);

  useEffect(() => {
    if (!due) return;
    const timer = window.setTimeout(() => {
      rememberSignupPopup(Date.now());
      setOpen(true);
    }, SIGNUP_POPUP_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [due, pathname]);

  if (!open) return null;
  return (
    <Dialog open onOpenChange={(next) => { if (!next) setOpen(false); }}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-md rounded-xl" data-testid="signup-popup">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl">Get waiver tips and RentalWaivers updates</DialogTitle>
          <DialogDescription>Practical ideas for rental and activity businesses, sent occasionally.</DialogDescription>
        </DialogHeader>
        <SignupForm idPrefix="signup-popup" />
      </DialogContent>
    </Dialog>
  );
}
