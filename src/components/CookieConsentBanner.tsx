import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import {
  STORAGE_KEY,
  OPEN_SETTINGS_EVENT,
  isConsentRequiredRegion,
  loadGoogleAds,
  saveConsentChoice,
  updateConsent,
} from "@/lib/google-ads";
import { isNativeApp } from "@/lib/platform";
import { emailitChoice, isEmailitPage, saveEmailitChoice, EMAILIT_CHOICE_KEY } from "@/lib/emailit";

export function CookieConsentBanner() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const [advertising, setAdvertising] = useState(() => {
    try { return localStorage.getItem(STORAGE_KEY) === "granted"; } catch { return false; }
  });
  const [marketing, setMarketing] = useState(() => emailitChoice() === "granted");
  const privacySignal = Boolean((navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl);

  useEffect(() => {
    if (!isNativeApp() && !privacySignal && isEmailitPage(pathname) && !emailitChoice()) setOpen(true);
  }, [pathname, privacySignal]);

  useEffect(() => {
    if (isNativeApp()) return;
    let stored: string | null = null;
    try { stored = localStorage.getItem(STORAGE_KEY); } catch { /* ignore */ }
    if (stored) {
      void loadGoogleAds();
    } else {
      void isConsentRequiredRegion().then((required) => {
        if (required) setOpen(true);
        else void loadGoogleAds();
      });
    }
    const onOpen = () => {
      try { setAdvertising(localStorage.getItem(STORAGE_KEY) === "granted"); } catch { setAdvertising(false); }
      setMarketing(emailitChoice() === "granted");
      setOpen(true);
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === EMAILIT_CHOICE_KEY) setMarketing(e.newValue === "granted");
      if (e.key === STORAGE_KEY && (e.newValue === "granted" || e.newValue === "denied")) {
        updateConsent(e.newValue);
        if (e.newValue === "granted") void loadGoogleAds();
      }
    };
    window.addEventListener(OPEN_SETTINGS_EVENT, onOpen);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(OPEN_SETTINGS_EVENT, onOpen);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  if (!open) return null;

  const choose = (d: "granted" | "denied") => {
    saveConsentChoice(privacySignal ? "denied" : d);
    saveEmailitChoice(privacySignal ? "denied" : d);
    setOpen(false);
  };
  const save = () => {
    saveConsentChoice(advertising && !privacySignal ? "granted" : "denied");
    saveEmailitChoice(marketing && !privacySignal ? "granted" : "denied");
    setOpen(false);
  };

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label="Cookie choices"
      className="fixed inset-x-0 bottom-0 z-[60] border-t border-border bg-background/95 p-4 shadow-lg backdrop-blur"
      style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
    >
      <div className="mx-auto flex max-w-4xl flex-col gap-3 sm:flex-row sm:items-center">
        <p className="text-sm text-muted-foreground sm:flex-1">
          Optional advertising cookies measure signups from our ads. Emailit marketing forms can collect details you submit and remember form interactions. These choices help us improve the site and measure our advertising. You can change this
          anytime under "Cookie settings" in the footer. See our{" "}
          <Link to="/privacy" className="underline">privacy policy</Link>.
        </p>
        <div className="flex flex-col gap-2 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={advertising && !privacySignal} disabled={privacySignal} onChange={e => setAdvertising(e.target.checked)} />Advertising, provided by Google Ads</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={marketing && !privacySignal} disabled={privacySignal} onChange={e => setMarketing(e.target.checked)} />Marketing forms, provided by Emailit</label>
          {privacySignal && <p>Your browser's privacy signal keeps these off.</p>}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" className="min-h-[44px] flex-1 sm:flex-none" onClick={() => choose("denied")}>
            Reject all
          </Button>
          <Button variant="outline" className="min-h-[44px] flex-1 sm:flex-none" onClick={() => choose("granted")}>
            Accept all
          </Button>
          <Button variant="outline" className="min-h-[44px] flex-1 sm:flex-none" onClick={save}>Save choices</Button>
        </div>
      </div>
    </div>
  );
}
