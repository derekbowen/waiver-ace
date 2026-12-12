import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), native: false }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: mocks.rpc } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'operator' }, profile: { email: 'operator@example.test' }, signOut: vi.fn() }) }));
vi.mock('@/lib/platform', () => ({ isNativeIOS: () => mocks.native }));
vi.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ theme: 'light', toggle: vi.fn() }) }));
import { DashboardLayout } from './DashboardLayout';
function mount() { render(<MemoryRouter><DashboardLayout><p>Workspace</p></DashboardLayout></MemoryRouter>); }
afterEach(cleanup);
beforeEach(() => { mocks.native = false; mocks.rpc.mockReset().mockResolvedValue({ data: false, error: null }); });
describe('account navigation permissions', () => {
  it('keeps signing discoverable without changing organization rollout', () => {
    mount();
    expect(screen.getAllByRole('link', { name: /Signatures/ }).every(link => link.getAttribute('href') === '/esignatures')).toBe(true);
    expect(mocks.rpc).toHaveBeenCalledWith('is_crm_admin');
    expect(screen.queryByRole('link', { name: /^CRM$/ })).not.toBeInTheDocument();
  });
  it('shows CRM only after the owner allowlist confirms access', async () => {
    mocks.rpc.mockResolvedValue({ data: true, error: null }); mount();
    await waitFor(() => expect(screen.getByRole('link', { name: /^CRM$/ })).toBeInTheDocument());
  });
  it('does not expose CRM when the permission check fails', async () => {
    mocks.rpc.mockResolvedValue({ data: true, error: new Error('Denied') }); mount();
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalled());
    expect(screen.queryByRole('link', { name: /^CRM$/ })).not.toBeInTheDocument();
  });
  it('keeps credit purchases out of the native iOS menu', () => {
    mocks.native = true; mount();
    expect(screen.queryByRole('link', { name: /^Pricing$/ })).not.toBeInTheDocument();
  });
});
