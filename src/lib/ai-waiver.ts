import { supabase } from "@/integrations/supabase/client";
import { AI_WAIVER_COST } from "../../supabase/functions/ai-waiver-builder/draft";

export { AI_WAIVER_COST };

export interface AiWaiverStatus {
  ready: boolean;
  free_available: boolean;
  cost: number;
  credits: number;
  business_name: string;
}

export interface AiWaiverDraft {
  name: string;
  body: string;
  allow_minors: boolean;
  sections: { kind: string; heading: string }[];
}

export interface AiWaiverResult {
  draft: AiWaiverDraft;
  free: boolean;
  charged: number;
  new_balance: number | null;
}

export interface AiWaiverAnswers {
  business_name: string;
  business_type: string;
  state: string;
  activities: string;
  options: { minors: boolean; equipment: boolean; photo_consent: boolean; weather: boolean; medical: boolean };
}

export const AI_BUSINESS_TYPES = [
  "Bounce house / party rental", "Indoor playground", "Kayak / paddleboard rental", "Boat rental", "Golf cart rental",
  "Vacation rental with pool", "Equipment rental", "Escape room", "Paintball / airsoft", "ATV / off-road", "Bike / e-bike rental", "Guided tour",
];

export const AI_OPTIONS: { key: keyof AiWaiverAnswers["options"]; label: string; hint: string }[] = [
  { key: "minors", label: "Children take part", hint: "Adds parent / guardian consent" },
  { key: "equipment", label: "Guests use our equipment", hint: "Adds damage and care responsibility" },
  { key: "medical", label: "Emergency medical authorization", hint: "Fitness to take part and emergency care" },
  { key: "photo_consent", label: "Photo and video consent", hint: "Guests can decline" },
  { key: "weather", label: "Weather and cancellations", hint: "Delays, closures and refunds" },
];

/** What the next AI waiver costs this account, in the words shown on buttons. */
export function aiWaiverPrice(status: Pick<AiWaiverStatus, "free_available" | "cost">): string {
  return status.free_available ? "Free" : `${status.cost} credits`;
}

export function canAffordAiWaiver(status: Pick<AiWaiverStatus, "free_available" | "cost" | "credits">): boolean {
  return status.free_available || status.credits >= status.cost;
}

export class AiWaiverError extends Error {
  constructor(message: string, public code: string) {
    super(message);
  }
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("ai-waiver-builder", { body });
  if (!error) return data as T;
  const response = (error as { context?: Response }).context;
  const detail = response && typeof response.json === "function" ? await response.json().catch(() => null) : null;
  // No answer from the server: the outcome is unknown, so the same request must be retried, not a new one.
  throw new AiWaiverError(detail?.error || "We couldn't reach the waiver builder. Check your connection and try again.", detail?.code || "network");
}

export async function fetchAiWaiverStatus(): Promise<AiWaiverStatus> {
  try {
    return await call<AiWaiverStatus>({ action: "status" });
  } catch {
    return { ready: false, free_available: false, cost: AI_WAIVER_COST, credits: 0, business_name: "" };
  }
}

export function generateAiWaiver(requestId: string, answers: AiWaiverAnswers): Promise<AiWaiverResult> {
  return call<AiWaiverResult>({ action: "generate", request_id: requestId, ...answers });
}

/** After these the server has closed the attempt, so the next try must be a fresh request. */
export function needsNewRequest(code: string): boolean {
  return code === "generation_failed" || code === "retry";
}
