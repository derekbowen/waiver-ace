import { useMemo, useRef, useState } from "react";
import { ArrowLeft, Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BuyCreditsLink } from "@/components/BuyCreditsLink";
import { trackAiWaiver } from "@/lib/gtm-events";
import {
  AI_BUSINESS_TYPES, AI_OPTIONS, AiWaiverError, aiWaiverPrice, canAffordAiWaiver, generateAiWaiver, needsNewRequest,
  type AiWaiverAnswers, type AiWaiverResult, type AiWaiverStatus,
} from "@/lib/ai-waiver";

interface Props {
  status: AiWaiverStatus;
  states: string[];
  onBack: () => void;
  onDraft: (result: AiWaiverResult) => void;
}

export function AiWaiverBuilder({ status, states, onBack, onDraft }: Props) {
  const [answers, setAnswers] = useState<AiWaiverAnswers>({
    business_name: status.business_name || "",
    business_type: "",
    state: "",
    activities: "",
    options: { minors: true, equipment: true, medical: true, photo_consent: false, weather: false },
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One id per set of answers: a retry or double-click reuses it and can never be charged twice.
  const attempt = useRef(0);
  const key = JSON.stringify(answers);
  const requestId = useMemo(() => crypto.randomUUID(), [key, attempt.current]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (patch: Partial<AiWaiverAnswers>) => setAnswers((a) => ({ ...a, ...patch }));
  const complete = answers.business_name.trim() && answers.business_type.trim() && answers.state;
  const affordable = canAffordAiWaiver(status);
  const price = aiWaiverPrice(status);

  const generate = async () => {
    if (busy || !complete || !affordable) return;
    setBusy(true);
    setError(null);
    trackAiWaiver("ai_waiver_started", { free: status.free_available, business_type: answers.business_type });
    try {
      const result = await generateAiWaiver(requestId, {
        ...answers,
        business_name: answers.business_name.trim(),
        business_type: answers.business_type.trim(),
        activities: answers.activities.trim(),
      });
      trackAiWaiver("ai_waiver_generated", { free: result.free, credits: result.charged, business_type: answers.business_type });
      attempt.current += 1;
      onDraft(result);
    } catch (err) {
      const e = err instanceof AiWaiverError ? err : new AiWaiverError("Something went wrong. Please try again.", "network");
      if (needsNewRequest(e.code)) attempt.current += 1;
      trackAiWaiver("ai_waiver_failed", { reason: e.code });
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="animate-fade-in max-w-2xl">
      <div className="flex items-center gap-4 mb-6">
        <Button variant="ghost" size="icon" onClick={onBack} disabled={busy} aria-label="Back">
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h1 className="font-heading text-2xl font-bold">Tell us about your business</h1>
          <p className="text-sm text-muted-foreground mt-1">
            We'll write your waiver in about 30 seconds.{" "}
            {status.free_available ? "Your first AI waiver is free." : `Each additional AI waiver is ${status.cost} credits.`}
          </p>
        </div>
      </div>

      <Card>
        <CardContent className="pt-6 space-y-6">
          <div className="space-y-2">
            <Label htmlFor="ai-business-name">Business name</Label>
            <Input id="ai-business-name" value={answers.business_name} maxLength={120} placeholder="e.g. Sunset Party Rentals"
              onChange={(e) => set({ business_name: e.target.value })} />
          </div>

          <div className="space-y-2">
            <Label htmlFor="ai-business-type">What kind of business is it?</Label>
            <div className="flex flex-wrap gap-2">
              {AI_BUSINESS_TYPES.map((t) => (
                <button key={t} type="button" onClick={() => set({ business_type: t })}
                  className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${answers.business_type === t ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-accent"}`}>
                  {t}
                </button>
              ))}
            </div>
            <Input id="ai-business-type" value={answers.business_type} maxLength={120} placeholder="Or type your own, e.g. Axe throwing venue"
              onChange={(e) => set({ business_type: e.target.value })} />
          </div>

          <div className="space-y-2">
            <Label htmlFor="ai-state">State</Label>
            <select id="ai-state" value={answers.state} onChange={(e) => set({ state: e.target.value })}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <option value="">Select a state...</option>
              {states.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="ai-activities">What do guests do or rent? <span className="text-muted-foreground font-normal">(optional)</span></Label>
            <Input id="ai-activities" value={answers.activities} maxLength={600} placeholder="e.g. Bounce houses, water slides, delivered and set up at the customer's home"
              onChange={(e) => set({ activities: e.target.value })} />
          </div>

          <fieldset className="space-y-3">
            <legend className="text-sm font-medium mb-1">What should the waiver cover?</legend>
            {AI_OPTIONS.map((o) => (
              <label key={o.key} htmlFor={`ai-opt-${o.key}`} className="flex items-start gap-3 rounded-lg border p-3 cursor-pointer">
                <Checkbox id={`ai-opt-${o.key}`} className="mt-0.5" checked={answers.options[o.key]}
                  onCheckedChange={(v) => set({ options: { ...answers.options, [o.key]: v === true } })} />
                <span>
                  <span className="block text-sm font-medium">{o.label}</span>
                  <span className="block text-xs text-muted-foreground">{o.hint}</span>
                </span>
              </label>
            ))}
          </fieldset>

          {!affordable && (
            <p className="text-sm rounded-lg border border-warning/50 bg-warning/5 p-3">
              You need {status.cost} credits for another AI waiver and have {status.credits}. Ready-made templates are still free. <BuyCreditsLink />
            </p>
          )}
          {error && <p role="alert" className="text-sm rounded-lg border border-destructive/50 bg-destructive/5 p-3">{error}</p>}

          <Button size="lg" className="w-full h-12 gap-2" onClick={generate} disabled={busy || !complete || !affordable}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {busy ? "Writing your waiver…" : `Generate my waiver — ${price}`}
          </Button>
          <p className="text-xs text-muted-foreground text-center">
            You'll review and edit the draft before anything goes live. If it can't be written, you aren't charged.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
