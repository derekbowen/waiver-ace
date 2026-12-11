import { FormEvent, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { rememberSignupPopup, submitEmailSignup } from "@/lib/emailit";

/** Email field for the website list, used by the popup and the footer block. */
export function SignupForm({ idPrefix, onDone }: { idPrefix: string; onDone?: () => void }) {
  const openedAt = useRef(Date.now());
  const trap = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState("");

  if (state === "done") {
    return <p role="status" className="text-sm font-medium text-foreground">Thanks, you're on the list.</p>;
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (state === "sending") return;
    setError("");
    setState("sending");
    const result = await submitEmailSignup(email, openedAt.current, trap.current?.value ?? "");
    if (result === "ok") {
      rememberSignupPopup("subscribed");
      setState("done");
      onDone?.();
      return;
    }
    setState("idle");
    setError(result === "invalid" ? "Please enter a valid email address." : "That didn't go through. Please try again in a moment.");
  };
  return (
    <form onSubmit={submit} noValidate className="w-full text-left">
      <label htmlFor={`${idPrefix}-email`} className="sr-only">Email address</label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          id={`${idPrefix}-email`}
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="you@yourbusiness.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${idPrefix}-error` : undefined}
          className="h-11 flex-1 text-base"
          required
        />
        <Button type="submit" className="h-11 shrink-0" disabled={state === "sending"}>
          {state === "sending" ? "Subscribing…" : "Subscribe"}
        </Button>
      </div>
      {/* Left empty by people; filled by automated form-fillers. */}
      <input ref={trap} type="text" name="company_website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 opacity-0" />
      {error && <p id={`${idPrefix}-error`} role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
      <p className="mt-3 text-xs text-muted-foreground">
        Occasional emails, unsubscribe anytime. Your address is sent to Emailit, our email provider. See our{" "}
        <Link to="/privacy" className="underline">privacy policy</Link>.
      </p>
    </form>
  );
}
