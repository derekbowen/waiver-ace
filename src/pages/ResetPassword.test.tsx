import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { BrowserRouter, MemoryRouter } from "react-router-dom";
const auth = vi.hoisted(() => ({ getSession: vi.fn(), getUser: vi.fn(), onAuthStateChange: vi.fn(), updateUser: vi.fn(), signOut: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth } }));
vi.mock("@/hooks/useNoindex", () => ({ useNoindex: () => {} }));
import ResetPassword from "./ResetPassword";
import { clearPasswordRecovery, hasPasswordRecovery, observePasswordRecovery } from "@/lib/password-recovery";
const token = (id: string) => `header.${btoa(JSON.stringify({ session_id: id }))}.signature`;
const session = { access_token: token("recovery-session"), expires_at: Math.floor(Date.now()/1000)+3600, user: { id: "test-user" } };
const renderPage = () => render(<MemoryRouter><ResetPassword /></MemoryRouter>);
describe("recovery grant", () => {
  beforeEach(() => {
    vi.clearAllMocks(); clearPasswordRecovery(); sessionStorage.clear(); window.history.replaceState({}, "", "/reset-password");
    auth.getSession.mockResolvedValue({ data: { session }, error: null });
    auth.getUser.mockResolvedValue({ data: { user: session.user }, error: null });
    auth.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } });
    auth.updateUser.mockResolvedValue({ error: null });
    observePasswordRecovery(auth);
  });
  it("keeps a validated recovery session usable after refresh strips the URL hash", async () => {
    sessionStorage.setItem("rw_password_recovery", JSON.stringify({ sessionId: "recovery-session", userId: "test-user", expiresAt: Date.now()+3600000 }));
    renderPage();
    await waitFor(() => expect(screen.getByRole("button", { name: "Save new password" })).toBeEnabled());
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: "new-test-password" } });
    fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value: "new-test-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Save new password" }));
    await waitFor(() => expect(auth.updateUser).toHaveBeenCalledWith({ password: "new-test-password" }));
  });
  it("does not accept an ordinary authenticated session as a recovery grant", async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText(/This reset link is invalid/)).toBeInTheDocument(), { timeout: 2500 });
    expect(auth.updateUser).not.toHaveBeenCalled();
  });
  it("handles a recovery event arriving after the initial session check", async () => {
    renderPage();
    await screen.findByText(/This reset link is invalid/);
    for (const [callback] of auth.onAuthStateChange.mock.calls) callback("PASSWORD_RECOVERY", session);
    await screen.findByRole("button", { name: "Save new password" });
    expect(auth.getUser).toHaveBeenCalledWith(session.access_token);
  });
  it("rejects a locally stored recovery marker if the server rejects the user", async () => {
    sessionStorage.setItem("rw_password_recovery", JSON.stringify({ sessionId: "recovery-session", userId: "test-user", expiresAt: Date.now()+3600000 }));
    auth.getUser.mockResolvedValue({ data: { user: null }, error: { message: "Invalid session" } });
    renderPage();
    await screen.findByText(/This reset link is invalid/);
    expect(screen.queryByRole("button", { name: "Save new password" })).not.toBeInTheDocument();
  });
  it("does not authorize a signed-out visitor using type=recovery alone", async () => {
    window.history.replaceState({}, "", "/reset-password#type=recovery");
    auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    auth.getUser.mockResolvedValue({ data: { user: null }, error: null });
    renderPage();
    await waitFor(() => expect(screen.getByText(/This reset link is invalid/)).toBeInTheDocument(), { timeout: 2500 });
    expect(auth.updateUser).not.toHaveBeenCalled();
  });
  it.each(["?error=access_denied&error_code=otp_expired", "#error=access_denied&error_code=otp_expired"])("rejects account B's failed callback over account A's unfinished recovery: %s", async (callback) => {
    auth.onAuthStateChange.mock.calls[0][0]("PASSWORD_RECOVERY", session);
    expect(hasPasswordRecovery(session as never)).toBe(true);
    window.history.replaceState({}, "", `/reset-password${callback}`);
    renderPage();
    await screen.findByText(/This reset link is invalid/);
    expect(screen.queryByRole("button", { name: "Save new password" })).not.toBeInTheDocument();
    expect(hasPasswordRecovery(session as never)).toBe(false);
    expect(auth.getUser).not.toHaveBeenCalled();
    expect(auth.updateUser).not.toHaveBeenCalled();
    // A later event cannot reopen the page after this callback failed.
    for (const [handler] of auth.onAuthStateChange.mock.calls) handler("PASSWORD_RECOVERY", session);
    await waitFor(() => expect(screen.queryByLabelText("New password")).not.toBeInTheDocument());
    expect(auth.signOut).not.toHaveBeenCalled();
  });
  it("accepts an observed event before mounting and retains it after page refresh", async () => {
    auth.onAuthStateChange.mock.calls[0][0]("PASSWORD_RECOVERY", session);
    const mounted = renderPage();
    await screen.findByRole("button", { name: "Save new password" });
    mounted.unmount();
    renderPage();
    await screen.findByRole("button", { name: "Save new password" });
    expect(auth.getUser).toHaveBeenCalledWith(session.access_token);
  });
  it("closes an already open recovery form when a failed fragment arrives without a page reload", async () => {
    auth.onAuthStateChange.mock.calls[0][0]("PASSWORD_RECOVERY", session);
    render(<BrowserRouter><ResetPassword /></BrowserRouter>);
    await screen.findByRole("button", { name: "Save new password" });
    window.history.replaceState({}, "", "/reset-password#error=access_denied&error_code=otp_expired");
    fireEvent.popState(window);
    await screen.findByText(/This reset link is invalid/);
    expect(screen.queryByLabelText("New password")).not.toBeInTheDocument();
    expect(auth.updateUser).not.toHaveBeenCalled();
    expect(auth.signOut).not.toHaveBeenCalled();
  });
});
