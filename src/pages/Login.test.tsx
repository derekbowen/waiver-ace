import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const auth = vi.hoisted(() => ({ signUp: vi.fn(), signInWithPassword: vi.fn(), resend: vi.fn() }));
const oauth = vi.hoisted(() => ({ signInWithOAuth: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth } }));
vi.mock("@/integrations/lovable", () => ({ lovable: { auth: oauth } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, loading: false }) }));
vi.mock("@/hooks/useNoindex", () => ({ useNoindex: () => {} }));
vi.mock("@/lib/gtm-events", () => ({ trackSignUp: vi.fn(), trackSignIn: vi.fn(), trackSignUpStarted: vi.fn() }));
import Login from "./Login";
const address = "controlled-test@example.com";
function submit(path = "/signup?utm_source=email&ref=TEST") {
  render(<MemoryRouter initialEntries={[path]}><Login /></MemoryRouter>);
  if (path.startsWith("/signup")) fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Test Operator" } });
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: address } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "test-password" } });
  fireEvent.click(screen.getByRole("button", { name: path.startsWith("/signup") ? "Create account" : "Sign in" }));
}
describe("email confirmation", () => {
  beforeEach(() => {
    vi.clearAllMocks(); localStorage.clear(); sessionStorage.clear();
    auth.signUp.mockResolvedValue({ data: { session: null, user: { identities: [{ id: "test" }] } }, error: null });
    auth.signInWithPassword.mockResolvedValue({ error: { message: "Email not confirmed" } });
    auth.resend.mockResolvedValue({ error: null });
    oauth.signInWithOAuth.mockResolvedValue({ error: null });
  });
  afterEach(() => vi.useRealTimers());
  it("keeps a confirmation state for a signup without a session and preserves attribution", async () => {
    submit();
    await screen.findByRole("heading", { name: "Check your email" });
    expect(screen.getByText(address)).toBeInTheDocument();
    expect(auth.signUp.mock.calls[0][0].options.data.signup_attribution).toMatchObject({ utm_source: "email" });
    expect(sessionStorage.getItem("referral_code")).toBe("TEST");
    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
  });
  it("offers the same confirmation state after unconfirmed password sign-in", async () => {
    submit("/login");
    await screen.findByRole("heading", { name: "Check your email" });
    expect(screen.getByText(address)).toBeInTheDocument();
    expect(auth.resend).not.toHaveBeenCalled();
  });
  it.each(["/signup?utm_source=email&ref=TEST", "/login"])("keeps both OAuth handlers usable after confirmation at %s", async (path) => {
    submit(path);
    await screen.findByRole("heading", { name: "Check your email" });
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    await waitFor(() => expect(oauth.signInWithOAuth).toHaveBeenCalledWith("google", { redirect_uri: window.location.origin }));
    fireEvent.click(screen.getByRole("button", { name: "Continue with Apple" }));
    await waitFor(() => expect(oauth.signInWithOAuth).toHaveBeenCalledWith("apple", { redirect_uri: window.location.origin }));
  });
  it("enforces a 60-second resend cooldown and displays send errors without losing the address", async () => {
    vi.useFakeTimers();
    submit();
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByRole("heading", { name: "Check your email" })).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(59000));
    expect(screen.getByRole("button", { name: /Resend available/ })).toBeDisabled();
    expect(auth.resend).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1000));
    auth.resend.mockResolvedValue({ error: { message: "Too many requests. Please wait." } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Resend confirmation email" })));
    expect(auth.resend).toHaveBeenCalledTimes(1);
    expect(auth.resend.mock.calls[0][0]).toMatchObject({ type: "signup", email: address });
    expect(screen.getByRole("alert")).toHaveTextContent("Too many requests");
    expect(screen.getByRole("button", { name: /Resend available/ })).toBeDisabled();
    expect(screen.getByText(address)).toBeInTheDocument();
  });
  it("allows correcting the email while retaining campaign parameters", async () => {
    submit();
    await screen.findByRole("heading", { name: "Check your email" });
    fireEvent.click(screen.getByRole("button", { name: "Change email / Back to signup" }));
    await waitFor(() => expect(screen.getByLabelText("Email")).toHaveValue(address));
    expect(screen.getByLabelText("Password")).toHaveValue("");
  });
});
