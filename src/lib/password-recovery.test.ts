import type { Session } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it } from "vitest";
import { clearPasswordRecovery, hasPasswordRecovery, rememberPasswordRecovery } from "./password-recovery";
const session = (id = "session-a", user = "user-a") => ({ access_token: `header.${btoa(JSON.stringify({ session_id: id }))}.signature`, user: { id: user } }) as Session;
describe("recovery session state", () => {
  beforeEach(clearPasswordRecovery);
  it("expires exactly one hour after an observed recovery event", () => {
    rememberPasswordRecovery(session(), 1000);
    expect(hasPasswordRecovery(session(), 3599999)).toBe(true);
    expect(hasPasswordRecovery(session(), 3601000)).toBe(false);
  });
  it("rejects a different session even for the same user", () => {
    rememberPasswordRecovery(session());
    expect(hasPasswordRecovery(session("session-b"))).toBe(false);
  });
  it("rejects another user even with the same session identifier", () => {
    rememberPasswordRecovery(session());
    expect(hasPasswordRecovery(session("session-a", "user-b"))).toBe(false);
  });
  it("clears the recovery state after password update or sign-out", () => {
    rememberPasswordRecovery(session()); clearPasswordRecovery();
    expect(hasPasswordRecovery(session())).toBe(false);
  });
});
