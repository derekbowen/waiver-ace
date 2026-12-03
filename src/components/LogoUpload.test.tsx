import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ upload: vi.fn(), remove: vi.fn(), single: vi.fn(), update: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  storage: { from: () => ({ upload: mocks.upload, remove: mocks.remove, getPublicUrl: () => ({ data: { publicUrl: "https://backend.example/storage/v1/object/public/org-logos/test.png" } }) }) },
  from: () => ({ update: mocks.update }),
} }));
import { LogoUpload } from "./LogoUpload";
const org = "00000000-0000-4000-8000-000000000001";
describe("logo upload persistence", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.upload.mockResolvedValue({ error: null });
    mocks.remove.mockResolvedValue({ error: null });
    mocks.single.mockResolvedValue({ data: { id: org }, error: null });
    mocks.update.mockReturnValue({ eq: () => ({ select: () => ({ single: mocks.single }) }) });
  });
  it("saves the permanent logo URL after uploading to organization storage", async () => {
    const uploaded = vi.fn();
    render(<LogoUpload orgId={org} onUploaded={uploaded} onBusyChange={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Upload business logo"), { target: { files: [new File(["png"], "logo.png", { type: "image/png" })] } });
    await waitFor(() => expect(uploaded).toHaveBeenCalledTimes(1));
    expect(mocks.upload.mock.calls[0][0]).toMatch(new RegExp(`^${org}/`));
    expect(mocks.update).toHaveBeenCalledWith({ logo_url: uploaded.mock.calls[0][0] });
    expect(uploaded.mock.calls[0][0]).toContain("/functions/v1/business-logo?path=");
  });
  it("does not report success and removes an orphan when saving fails", async () => {
    mocks.single.mockResolvedValue({ data: null, error: { message: "denied" } });
    const uploaded = vi.fn();
    render(<LogoUpload orgId={org} onUploaded={uploaded} onBusyChange={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Upload business logo"), { target: { files: [new File(["png"], "logo.png", { type: "image/png" })] } });
    await screen.findByRole("alert");
    expect(uploaded).not.toHaveBeenCalled();
    expect(mocks.remove).toHaveBeenCalledWith([mocks.upload.mock.calls[0][0]]);
  });
});