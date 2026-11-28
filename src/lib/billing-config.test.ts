import { describe, expect, it } from "vitest";
import { CREDIT_PACKAGES, CHECKOUT_PACKAGES, SIGNUP_CREDITS, STANDARD_WAIVER_CREDITS, creditUnitPrice } from "../../supabase/functions/_shared/billing-config";
import { CREDIT_PACKAGES as PUBLIC_PACKAGES } from "./credit-packages";
import { calculateCreditCost } from "./credit-cost";
import { WEB_SIGNUP_CREDITS, IOS_SIGNUP_CREDITS } from "./platform";

describe("production pricing rules", () => {
  it("grants 100 complimentary credits on web and iOS", () => {
    expect(SIGNUP_CREDITS).toBe(100);
    expect(WEB_SIGNUP_CREDITS).toBe(100);
    expect(IOS_SIGNUP_CREDITS).toBe(100);
  });
  it("uses one standard credit and preserves the three existing one-credit premium charges", () => {
    expect(STANDARD_WAIVER_CREDITS).toBe(1);
    expect(calculateCreditCost({}).total).toBe(1);
    expect(calculateCreditCost({ isBranded: true }).total).toBe(2);
    expect(calculateCreditCost({ requirePhoto: true }).total).toBe(2);
    expect(calculateCreditCost({ requireVideo: true }).total).toBe(2);
    expect(calculateCreditCost({ requirePhoto: true, requireVideo: true, isBranded: true }).total).toBe(4);
  });
  it("preserves all verified checkout quantities and USD prices", () => {
    expect(CREDIT_PACKAGES.map((p) => [p.credits, p.priceCents])).toEqual([
      [200,2000], [550,5000], [1250,10000], [3500,25000], [8000,50000],
    ]);
    for (const p of PUBLIC_PACKAGES) {
      expect(CHECKOUT_PACKAGES[p.id].credits).toBe(p.credits);
      expect(CHECKOUT_PACKAGES[p.id].price).toBe(p.price * 100);
    }
  });
  it("shows accurate rather than truncated unit prices", () => {
    expect(creditUnitPrice(5000,550)).toBe("9.09¢");
    expect(creditUnitPrice(25000,3500)).toBe("7.14¢");
    expect(creditUnitPrice(50000,8000)).toBe("6.25¢");
  });
});