import { ReactNode, useLayoutEffect, useReducer } from "react";
import { useLocation } from "react-router-dom";
import { canLoadEmailit, EMAILIT_CHOICE_KEY, EMAILIT_CONSENT_EVENT, emailitStarted, loadEmailit } from "@/lib/emailit";
import { isNativeApp } from "@/lib/platform";

/** A fresh document removes third-party listeners before any private UI renders. */
export function EmailitBoundary({ children }: { children: ReactNode }) {
  const location = useLocation();
  const [, refresh] = useReducer(n => n + 1, 0);
  const privacySignal = Boolean((navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl);
  const allowed = canLoadEmailit(location.pathname, isNativeApp(), privacySignal);
  const reset = emailitStarted() && !allowed;
  useLayoutEffect(() => {
    if (reset) { window.location.replace(window.location.href); return; }
    if (allowed) loadEmailit();
  }, [allowed, reset, location.pathname]);
  useLayoutEffect(() => {
    const changed = () => refresh();
    const storage = (event: StorageEvent) => { if (!event.key || event.key === EMAILIT_CHOICE_KEY) changed(); };
    window.addEventListener(EMAILIT_CONSENT_EVENT, changed);
    window.addEventListener("storage", storage);
    return () => {
      window.removeEventListener(EMAILIT_CONSENT_EVENT, changed);
      window.removeEventListener("storage", storage);
    };
  }, []);
  return reset ? null : children;
}