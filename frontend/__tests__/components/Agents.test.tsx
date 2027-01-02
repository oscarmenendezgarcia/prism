/** Agents & API: the agents of whoever is signed in, connecting one with a line, and the tokens made by hand. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AgentsModal } from '../../src/components/modals/AgentsModal';
import { useAppStore } from '../../src/stores/useAppStore';
import { useAuthStore } from '../../src/stores/useAuthStore';
import * as api from '../../src/api/client';
import type { ApiToken, ConnectedAgent, Role } from '../../src/types';

const polls = vi.hoisted(() => new Set<() => void>());
vi.mock('../../src/hooks/usePolling', () => ({ onPoll: (ask: () => void) => { polls.add(ask); return () => polls.delete(ask); } }));
vi.mock('../../src/api/client', () => ({
  getApiTokens: vi.fn(), createApiToken: vi.fn(), createAgentToken: vi.fn(), deleteApiToken: vi.fn(), getWorkerHarnesses: vi.fn(),
  renameAgent: vi.fn(), createAgentLink: vi.fn(), changeAgentLink: vi.fn(), deleteAgentLink: vi.fn(), getAgentLink: vi.fn(), getIssue: vi.fn(),
}));

const inDays = (days: number) => new Date(Date.now() + days * 864e5).toISOString();
const script: ApiToken = { id: 'p1', name: 'CI script', access: 'full', createdAt: '', lastUsedAt: null, expiresAt: null, kind: 'personal' };
const codex: ApiToken = {
  id: 'a1', name: 'laptop', access: 'full', createdAt: '', lastUsedAt: null, expiresAt: inDays(60),
  kind: 'agent', harness: 'codex', harnessLabel: 'Codex', label: 'laptop', spaceIds: ['s1'],
};
const claude: ConnectedAgent = { id: 'k1', harness: 'claude-code', harnessLabel: 'Claude Code', folder: 'harbor', computer: 'mac', ready: true, issue: null };
const showToast = vi.fn();
const signIn = (role: Role) => useAuthStore.setState({ status: { user: { role } } } as never);
const poll = () => act(async () => { polls.forEach((ask) => ask()); });
const status = (agents: ConnectedAgent[], more = {}) => vi.mocked(api.getAgentLink).mockResolvedValue({ id: 'l1', expired: false, used: agents.length > 0, agents, ...more });
const onClose = vi.fn();
const list = async () => { render(<AgentsModal connecting={false} onClose={onClose} />); await act(async () => {}); };
const connect = async () => { const shown = render(<AgentsModal connecting onClose={onClose} />); await act(async () => {}); return shown; };
const line = () => screen.getByText(/^npx /).textContent;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getApiTokens).mockResolvedValue([script, codex]);
  vi.mocked(api.getWorkerHarnesses).mockResolvedValue({ harnesses: [{ id: 'claude-code', label: 'Claude Code' }, { id: 'cursor', label: 'Cursor' }, { id: 'other', label: 'Other' }], executor: false });
  let made = 0;
  vi.mocked(api.createAgentLink).mockImplementation(async () => ({ id: `l${++made}`, code: `code-${made}`, expiresAt: inDays(1) }));
  vi.mocked(api.changeAgentLink).mockResolvedValue({});
  vi.mocked(api.deleteAgentLink).mockResolvedValue({});
  vi.mocked(api.deleteApiToken).mockResolvedValue({ deleted: true, id: '' });
  status([]);
  signIn('member');
  useAppStore.setState({ spaces: [{ id: 's1', name: 'Web', statuses: [] }, { id: 's2', name: 'Docs', statuses: [] }] as never, showToast, accountDialog: null } as never);
});
afterEach(() => { vi.useRealTimers(); });

describe('your agents', () => {
  const choose = (item: string) => {
    fireEvent.click(screen.getByRole('button', { name: 'More for Codex · laptop' }));
    fireEvent.click(screen.getByRole('menuitem', { name: item }));
  };

  it('are apart from the tokens for scripts', async () => {
    await list();
    const row = screen.getByTestId('agent-row');
    expect(row).toHaveTextContent('Codex · laptop');
    expect(row).toHaveTextContent('Web · Not used yet');
    expect(within(screen.getByRole('list', { name: 'Tokens for scripts' })).getAllByTestId('token-row')).toHaveLength(1);
  });

  it('are not said to be none when they did not arrive, and one can still be connected', async () => {
    vi.mocked(api.getApiTokens).mockRejectedValue(new Error('No connection'));
    await list();
    expect(showToast).toHaveBeenCalledWith('No connection', 'error');
    expect(screen.queryByText(/An agent takes issues/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Connect an agent/ }));
    expect(useAppStore.getState().accountDialog).toBe('connect');
  });

  it.each([[20, null], [3, 'Stops in 3 days.'], [1, 'Stops in 1 day.'], [-1, 'Stopped: its time ran out.']])('with %i days left, say %s', async (days, said) => {
    vi.mocked(api.getApiTokens).mockResolvedValue([{ ...codex, expiresAt: inDays(days) }]);
    await list();
    if (said) expect(screen.getByTestId('agent-row')).toHaveTextContent(said);
    expect(screen.queryAllByRole('button', { name: 'Connect it again' })).toHaveLength(said ? 1 : 0);
  });

  it('take another name with Enter, and keep the one they have with Escape', async () => {
    vi.mocked(api.renameAgent).mockResolvedValue(codex);
    await list();
    choose('Rename');
    const field = screen.getByRole('textbox', { name: 'Name of Codex · laptop' });
    expect(field).toHaveFocus();
    fireEvent.change(field, { target: { value: 'nope' } });
    await act(async () => { fireEvent.keyDown(field, { key: 'Escape' }); });
    expect(api.renameAgent).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    choose('Rename');
    const again = screen.getByRole('textbox', { name: 'Name of Codex · laptop' });
    fireEvent.change(again, { target: { value: ' Night shift ' } });
    await act(async () => { fireEvent.keyDown(again, { key: 'Enter' }); });
    expect(vi.mocked(api.renameAgent).mock.calls).toEqual([['a1', 'Night shift']]);
  });

  it('are disconnected from their menu, and the focus stays in the list', async () => {
    vi.mocked(api.getApiTokens).mockResolvedValue([codex, { ...codex, id: 'a2', label: 'tower' }]);
    await list();
    vi.mocked(api.getApiTokens).mockResolvedValue([{ ...codex, id: 'a2', label: 'tower' }]);
    choose('Disconnect');
    await act(async () => {});
    expect(api.deleteApiToken).toHaveBeenCalledWith('a1');
    expect(showToast).toHaveBeenCalledWith('Codex disconnected', 'success');
    expect(screen.getByRole('list', { name: 'Your agents' })).toHaveFocus();
    vi.mocked(api.getApiTokens).mockResolvedValue([]);
    fireEvent.click(screen.getByRole('button', { name: 'More for Codex · tower' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Disconnect' }));
    await act(async () => {});
    expect(screen.getByRole('button', { name: /Connect an agent/ })).toHaveFocus();
  });
});

describe('connecting one', () => {
  it('gives a line with the address of this page, and the code after the #', async () => {
    await connect();
    expect(screen.getByRole('dialog', { name: 'Connect an agent' })).toBeInTheDocument();
    expect(line()).toBe(`npx -y prism-kanban@latest connect "${window.location.origin}/c#code-1"`);
    expect(api.createAgentLink).toHaveBeenCalledWith({ spaceIds: null, days: 90 });
  });

  it('changing what it may do keeps the same line, and never leaves it without a space', async () => {
    await connect();
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Docs' }));
    expect(screen.getByRole('checkbox', { name: 'Web' })).toBeDisabled();
    await act(async () => { fireEvent.change(screen.getByRole('combobox'), { target: { value: '30' } }); });
    expect(vi.mocked(api.changeAgentLink).mock.calls).toEqual([['l1', { spaceIds: ['s1'], days: 90 }], ['l1', { spaceIds: ['s1'], days: 30 }]]);
    expect(screen.getByText(/It will work in your name, in Web, for 30 days/)).toBeInTheDocument();
    expect(line()).toContain('code-1');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Docs' }));
    expect(screen.getByText(/in every space/)).toBeInTheDocument();
    await act(async () => {});
  });

  it('a change the server did not take is not shown as if it had', async () => {
    vi.mocked(api.changeAgentLink).mockRejectedValue(new Error('No connection'));
    await connect();
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    await act(async () => { fireEvent.click(screen.getByRole('checkbox', { name: 'Docs' })); });
    expect(screen.getByText(/in every space/)).toBeInTheDocument();
    expect(showToast).toHaveBeenCalledWith('No connection', 'error');
  });

  it('says so when it has connected, with the focus on it, and then what it took', async () => {
    await connect();
    status([claude]);
    await poll();
    expect(screen.getByRole('dialog', { name: 'Claude Code is connected' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Claude Code is connected' })).toHaveFocus();
    expect(screen.getByTestId('agent-connected')).toHaveTextContent('Close your agent and open it again in harbor, so that it sees Prism. Then ask it:');
    status([{ ...claude, issue: { id: 't1', key: 'SPR-10', title: 'Check the links' } }]);
    await poll();
    expect(screen.getByRole('status')).toHaveTextContent('It took SPR-10 Check the links');
    vi.mocked(api.getIssue).mockResolvedValue({ id: 't1', key: 'SPR-10', title: 'Check the links', spaceId: 's2' } as never);
    const setActiveSpace = vi.fn(); const openDetailPanel = vi.fn();
    useAppStore.setState({ setActiveSpace, openDetailPanel, loadBoard: vi.fn().mockResolvedValue(undefined) } as never);
    status([{ ...claude, issue: { id: 't1', key: 'SPR-10', title: 'Check the links now' } }]);
    await poll();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'See it' })); });
    expect(setActiveSpace).toHaveBeenCalledWith('s2');
    expect(openDetailPanel).toHaveBeenCalledOnce();
  });

  it.each<[ConnectedAgent[], RegExp]>([
    [[{ ...claude, harness: 'pi', harnessLabel: 'pi' }], /in harbor, so that it sees Prism\. If it asks whether you trust the folder, say yes\. Then/],
    [[{ ...claude, harness: 'hermes', harnessLabel: 'Hermes' }], /open it again, so that it sees Prism\. Then/],
  ])('tells each what it needs', async (agents, said) => {
    await connect();
    status(agents);
    await poll();
    expect(screen.getByTestId('agent-connected').textContent).toMatch(said);
  });

  it('undoes one that is not theirs, and gives a new line', async () => {
    await connect();
    status([claude, { ...claude, id: 'k2', harness: 'codex', harnessLabel: 'Codex' }]);
    await poll();
    expect(screen.getByRole('dialog', { name: 'Your agents are connected' })).toBeInTheDocument();
    status([]);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Disconnect them' })); });
    expect(vi.mocked(api.deleteAgentLink).mock.calls).toEqual([['l1']]);
    expect(line()).toContain('code-2');
  });

  it('makes another line when this one ran out, or was used and nobody came', async () => {
    vi.useFakeTimers();
    await connect();
    status([], { expired: true });
    await poll();
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/line expired/), 'success');
    expect(line()).toContain('code-2');
    // Somebody has a key, and does not use it: it must not be used later, unseen.
    status([{ ...claude, ready: false }]);
    await poll();
    act(() => { vi.advanceTimersByTime(44_000); });
    await poll();
    expect(line()).toContain('code-2');
    act(() => { vi.advanceTimersByTime(2_000); });
    await poll();
    expect(api.deleteAgentLink).toHaveBeenCalledWith('l2');
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/was used, but its agent did not connect/), 'error');
    expect(line()).toContain('code-3');
  });

  it('shows one that has a key and has not finished, next to the one that has', async () => {
    await connect();
    status([claude, { ...claude, id: 'k2', harness: 'codex', harnessLabel: 'Codex', ready: false }]);
    await poll();
    expect(screen.getByRole('dialog', { name: 'Claude Code is connected' })).toBeInTheDocument();
    expect(screen.getByTestId('agent-connected')).toHaveTextContent(/Codex · harbor.*Not finished/);
  });

  it('without a line, says so and tries again', async () => {
    vi.mocked(api.createAgentLink).mockRejectedValueOnce(new Error('No connection'));
    await connect();
    expect(screen.getByRole('alert')).toHaveTextContent('Prism could not make the line.');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Try again' })); });
    expect(line()).toContain('code-1');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('after a minute says what may be missing, and asks no more once it is closed', async () => {
    vi.useFakeTimers();
    const { unmount } = await connect();
    expect(screen.queryByText(/Nothing yet/)).toBeNull();
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(screen.getByText(/Nothing yet\?/)).toHaveTextContent(window.location.host);
    unmount();
    expect(polls.size).toBe(0);
  });
});

describe('the tokens made by hand', () => {
  const name = (value: string) => fireEvent.change(screen.getByLabelText('Name of the token'), { target: { value } });
  const make = () => act(async () => { fireEvent.click(screen.getByRole('button', { name: 'New token' })); });

  it('are for a script or an agent, and are shown once', async () => {
    vi.mocked(api.createApiToken).mockResolvedValue({ ...script, secret: 'first' });
    vi.mocked(api.createAgentToken).mockResolvedValue({ ...codex, secret: 'second' });
    await list();
    expect(within(screen.getByLabelText('What it is for')).getAllByRole('option').map((o) => o.textContent)).toEqual(['A script', 'A script that only reads', 'Claude Code', 'Cursor', 'Another agent']);
    name('Backup');
    await make();
    expect(api.createApiToken).toHaveBeenCalledWith({ name: 'Backup', access: 'full', days: 90 });
    expect(screen.getByTestId('token-value')).toHaveFocus();
    expect(screen.getByTestId('token-value')).toHaveAccessibleDescription(/You won't see it again/);
    name('My cursor');
    fireEvent.change(screen.getByLabelText('What it is for'), { target: { value: 'cursor' } });
    await make();
    expect(api.createAgentToken).toHaveBeenCalledWith({ harness: 'cursor', label: 'My cursor', days: 90 });
    expect(screen.getByTestId('token-value')).toHaveValue('second');
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByTestId('token-value')).toBeNull();
    expect(screen.getByRole('list', { name: 'Tokens for scripts' })).toHaveFocus();
  });

  it('are revoked: the focus goes to the list, or stays on its button if it failed', async () => {
    vi.mocked(api.deleteApiToken).mockRejectedValueOnce(new Error('No connection'));
    await list();
    const revoke = screen.getByRole('button', { name: 'Revoke CI script' });
    revoke.focus();
    await act(async () => { fireEvent.click(revoke); });
    expect(showToast).toHaveBeenCalledWith('No connection', 'error');
    expect(revoke).toHaveFocus();
    await act(async () => { fireEvent.click(revoke); });
    await waitFor(() => expect(screen.getByRole('list', { name: 'Tokens for scripts' })).toHaveFocus());
  });

  it('of who only looks, only read', async () => {
    vi.mocked(api.createApiToken).mockResolvedValue({ ...script, secret: 'x' });
    signIn('viewer');
    await list();
    expect(screen.queryByLabelText('What it is for')).toBeNull();
    expect(api.getWorkerHarnesses).not.toHaveBeenCalled();
    name('Status page');
    await make();
    expect(api.createApiToken).toHaveBeenCalledWith({ name: 'Status page', access: 'read', days: 90 });
  });
});
