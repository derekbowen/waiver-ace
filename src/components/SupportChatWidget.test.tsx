import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ call: vi.fn(), auth: { user: null as null | { id: string }, loading: false } }));
vi.mock('@/lib/crm-client', () => ({ crmCall: mocks.call, acquisitionSource: () => ({}) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => mocks.auth }));
vi.mock('@/lib/platform', () => ({ getSignupPlatform: () => 'web' }));
import SupportChatWidget from './SupportChatWidget';
import { chatStorageKey } from '@/lib/chat-session';

const fresh = { token: 'rw_chat_' + 'b'.repeat(64), conversation: { id: 'new', status: 'open', control: 'ai' }, messages: [], ai_enabled: true };
const oldToken = 'rw_chat_' + 'a'.repeat(64);
function mount() { return render(<MemoryRouter><SupportChatWidget /></MemoryRouter>); }
function open() { fireEvent.click(screen.getByRole('button', { name: 'Open support chat' })); }

describe('support chat session recovery', () => {
  beforeEach(() => { Element.prototype.scrollTo = vi.fn(); localStorage.clear(); mocks.call.mockReset(); mocks.auth.user = null; mocks.auth.loading = false; mocks.call.mockResolvedValue(fresh); });
  afterEach(cleanup);
  it.each(['This conversation belongs to another account', 'Visitor session has expired', 'A visitor session is required'])('recovers from %s without deleting the old conversation', async error => {
    localStorage.setItem(chatStorageKey(), oldToken);
    mocks.call.mockRejectedValueOnce(new Error(error));
    mount(); open();
    await waitFor(() => expect(screen.getByLabelText('Chat message')).toBeEnabled());
    expect(mocks.call.mock.calls[0][1].token).toBe(oldToken);
    expect(mocks.call.mock.calls[1][0]).toBe('open');
    expect(mocks.call.mock.calls[1][1]).not.toHaveProperty('token');
    expect(mocks.call.mock.calls.some(([action]) => action === 'delete')).toBe(false);
    expect(localStorage.getItem(chatStorageKey())).toBe(fresh.token);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
  it('does not reuse the legacy shared token', async () => {
    localStorage.setItem('rw_chat_session_v1', oldToken);
    mount(); open();
    await waitFor(() => expect(screen.getByLabelText('Chat message')).toBeEnabled());
    expect(mocks.call.mock.calls[0][1]).not.toHaveProperty('token');
  });
  it('clears displayed messages on account changes and uses only that account’s token', async () => {
    mocks.auth.user = { id: 'account-a' };
    localStorage.setItem(chatStorageKey('account-a'), oldToken);
    mocks.call.mockResolvedValue({ ...fresh, token: undefined, messages: [{ id: 'private', role: 'user', content: 'Account A message' }] });
    const view = mount(); open();
    await screen.findByText('Account A message');
    const callsBeforeSwitch = mocks.call.mock.calls.length;
    mocks.auth.user = { id: 'account-b' };
    mocks.call.mockResolvedValue(fresh);
    view.rerender(<MemoryRouter><SupportChatWidget /></MemoryRouter>);
    expect(screen.queryByText('Account A message')).not.toBeInTheDocument();
    open();
    await waitFor(() => expect(screen.getByLabelText('Chat message')).toBeEnabled());
    expect(mocks.call.mock.calls[callsBeforeSwitch][1]).not.toHaveProperty('token');
    expect(chatStorageKey('account-a')).not.toBe(chatStorageKey('account-b'));
    expect(chatStorageKey()).not.toBe(chatStorageKey('account-b'));
  });
  it('keeps an unsent message and does not replay it when its session becomes unavailable', async () => {
    mount(); open();
    await waitFor(() => expect(screen.getByLabelText('Chat message')).toBeEnabled());
    mocks.call.mockImplementation(async action => { if (action === 'message') throw new Error('This conversation belongs to another account'); return fresh; });
    fireEvent.change(screen.getByLabelText('Chat message'), { target: { value: 'Help with check-in' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
    await waitFor(() => expect(screen.getByLabelText('Chat message')).toBeEnabled());
    expect(screen.getByLabelText('Chat message')).toHaveValue('Help with check-in');
    expect(mocks.call.mock.calls.filter(([action]) => action === 'message')).toHaveLength(1);
  });
  it('offers retry on a connection failure without automatically replaying requests', async () => {
    mocks.call.mockRejectedValueOnce(new Error('Unable to load conversation'));
    mount(); open();
    const retry = await screen.findByRole('button', { name: 'Retry connection' });
    expect(mocks.call).toHaveBeenCalledTimes(1);
    fireEvent.click(retry);
    await waitFor(() => expect(screen.getByLabelText('Chat message')).toBeEnabled());
  });
  it('does not endlessly retry when even a fresh session fails', async () => {
    localStorage.setItem(chatStorageKey(), oldToken);
    mocks.call.mockRejectedValue(new Error('This conversation belongs to another account'));
    mount(); open();
    await screen.findByRole('button', { name: 'Retry connection' });
    expect(mocks.call).toHaveBeenCalledTimes(2);
  });
  it('never carries a signed-in conversation into the signed-out widget', async () => {
    mocks.auth.user = { id: 'account-a' };
    localStorage.setItem(chatStorageKey('account-a'), oldToken);
    const view = mount(); open();
    await waitFor(() => expect(screen.getByLabelText('Chat message')).toBeEnabled());
    const callsBeforeSignout = mocks.call.mock.calls.length;
    mocks.auth.user = null;
    view.rerender(<MemoryRouter><SupportChatWidget /></MemoryRouter>);
    open();
    await waitFor(() => expect(screen.getByLabelText('Chat message')).toBeEnabled());
    expect(mocks.call.mock.calls[callsBeforeSignout][1]).not.toHaveProperty('token');
  });
  it('waits for authentication to settle before opening any conversation', () => {
    mocks.auth.loading = true;
    mount();
    expect(screen.queryByRole('button', { name: 'Open support chat' })).not.toBeInTheDocument();
    expect(mocks.call).not.toHaveBeenCalled();
  });
});