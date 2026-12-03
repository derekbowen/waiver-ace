import { createClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearPasswordRecovery, hasPasswordRecovery, observePasswordRecovery } from "./password-recovery";

// Real SDK, simulated provider only: no customer credentials or accounts are used.
describe("startup recovery subscription with the installed SDK", () => {
  beforeEach(() => {
    sessionStorage.clear(); clearPasswordRecovery();
    window.history.replaceState({}, "", "/reset-password");
  });
  afterEach(() => window.history.replaceState({}, "", "/reset-password"));

  it("captures URL recovery before React mounts and retains the observed grant after a fresh SDK startup", async () => {
    const user = { id: "sdk-test-user", aud: "authenticated", role: "authenticated", email: "test@example.com", app_metadata: {}, user_metadata: {}, created_at: "2026-12-03T00:00:00Z" };
    const accessToken = `header.${btoa(JSON.stringify({ session_id: "sdk-recovery", exp: Math.floor(Date.now()/1000)+3600 }))}.signature`;
    const hash = new URLSearchParams({ access_token: accessToken, refresh_token: "simulated-refresh", expires_in: "3600", token_type: "bearer", type: "recovery" });
    window.history.replaceState({}, "", `/reset-password#${hash}`);
    const fetcher = vi.fn(async () => new Response(JSON.stringify(user), { status: 200, headers: { "Content-Type": "application/json" } }));
    const storage = {
      getItem: (key: string) => sessionStorage.getItem(key),
      setItem: (key: string, value: string) => sessionStorage.setItem(key, value),
      removeItem: (key: string) => sessionStorage.removeItem(key),
    };
    const options = { global: { fetch: fetcher }, auth: { storage, storageKey: "rw-sdk-regression", autoRefreshToken: false } };
    const client = createClient("https://auth.example.com", "test-public-key", options);
    const subscription = observePasswordRecovery(client.auth);
    try {
      const initialized = await client.auth.initialize();
      expect(initialized.error).toBeNull();
      const first = await client.auth.getSession();
      await vi.waitFor(() => expect(hasPasswordRecovery(first.data.session)).toBe(true));
      expect(window.location.hash).toBe("");
      subscription.unsubscribe();
      // Reload the state module too: a real page refresh loses all module memory.
      vi.resetModules();
      const freshRecovery = await import("./password-recovery");
      const refreshed = createClient("https://auth.example.com", "test-public-key", options);
      const refreshedSubscription = freshRecovery.observePasswordRecovery(refreshed.auth);
      try {
        await refreshed.auth.initialize();
        const next = await refreshed.auth.getSession();
        expect(freshRecovery.hasPasswordRecovery(next.data.session)).toBe(true);
        expect((await refreshed.auth.getUser()).data.user?.id).toBe("sdk-test-user");
      } finally { refreshedSubscription.unsubscribe(); await refreshed.auth.stopAutoRefresh(); }
    } finally { subscription.unsubscribe(); await client.auth.stopAutoRefresh(); }
  });
});