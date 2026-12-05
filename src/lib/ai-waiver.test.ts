import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { AI_WAIVER_COST, aiWaiverPrice, canAffordAiWaiver, needsNewRequest } from "./ai-waiver";

describe("AI waiver pricing shown to customers", () => {
  it("the first AI waiver is free", () => {
    expect(aiWaiverPrice({ free_available: true, cost: AI_WAIVER_COST })).toBe("Free");
    expect(canAffordAiWaiver({ free_available: true, cost: AI_WAIVER_COST, credits: 0 })).toBe(true);
  });
  it("additional AI waivers cost 20 credits", () => {
    expect(aiWaiverPrice({ free_available: false, cost: AI_WAIVER_COST })).toBe("20 credits");
    expect(canAffordAiWaiver({ free_available: false, cost: AI_WAIVER_COST, credits: 19 })).toBe(false);
    expect(canAffordAiWaiver({ free_available: false, cost: AI_WAIVER_COST, credits: 20 })).toBe(true);
  });
  it("a lost connection retries the same request so it cannot be charged twice", () => {
    expect(needsNewRequest("network")).toBe(false);
    expect(needsNewRequest("in_progress")).toBe(false);
    expect(needsNewRequest("generation_failed")).toBe(true);
  });
});
