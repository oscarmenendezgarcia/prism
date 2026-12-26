import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { ApiTokens } from '../../src/components/modals/ApiTokens';
import { useAppStore } from '../../src/stores/useAppStore';
import { useAuthStore } from '../../src/stores/useAuthStore';
import * as api from '../../src/api/client';
import type { ApiToken } from '../../src/types';

vi.mock('../../src/api/client', () => ({
  getApiTokens: vi.fn(),
  createApiToken: vi.fn(),
  createAgentToken: vi.fn(),
  deleteApiToken: vi.fn(),
  getWorkerHarnesses: vi.fn(),
}));

const personal: ApiToken = { id: 'p1', name: 'CI script', access: 'full', createdAt: '', lastUsedAt: null, expiresAt: null, kind: 'personal' };
const agent: ApiToken = {
  id: 'a1', name: 'codex', access: 'full', createdAt: '', lastUsedAt: null, expiresAt: '2027-03-01T00:00:00Z',
  kind: 'agent', harness: 'codex', harnessLabel: 'Codex', label: 'Codex on my laptop', spaceIds: ['s1'],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getApiTokens).mockResolvedValue([personal, agent]);
  vi.mocked(api.getWorkerHarnesses).mockResolvedValue({ harnesses: [{ id: 'claude-code', label: 'Claude Code' }, { id: 'codex', label: 'Codex' }], executor: false });
  useAuthStore.setState({ status: { user: { role: 'member' } } } as never);
  useAppStore.setState({ spaces: [{ id: 's1', name: 'Web', statuses: [] }, { id: 's2', name: 'Docs', statuses: [] }] as never, showToast: vi.fn() } as never);
});

describe('ApiTokens — agents', () => {
  it('should_list_agent_tokens_apart_from_personal_ones', async () => {
    render(<ApiTokens />);
    const row = await screen.findByTestId('agent-token-row');
    expect(row).toHaveTextContent('Codex · Codex on my laptop');
    expect(row).toHaveTextContent('Web');
    expect(screen.getAllByTestId('token-row')).toHaveLength(1);
  });

  it('should_not_say_there_are_none_when_they_did_not_arrive', async () => {
    vi.mocked(api.getApiTokens).mockRejectedValue(new Error('No connection'));
    render(<ApiTokens />);
    await waitFor(() => expect(useAppStore.getState().showToast).toHaveBeenCalledWith('No connection', 'error'));
    expect(screen.queryByText('No tokens yet.')).toBeNull();
    expect(screen.queryByText('No agent tokens yet.')).toBeNull();
  });

  it('should_create_an_agent_token_and_show_the_secret_once', async () => {
    vi.mocked(api.createAgentToken).mockResolvedValue({ ...agent, secret: 'prism_secret_123' });
    render(<ApiTokens />);
    await screen.findByTestId('agent-token-row');
    await screen.findByRole('option', { name: 'Codex' });
    fireEvent.change(screen.getByTestId('agent-harness'), { target: { value: 'codex' } });
    fireEvent.change(screen.getByLabelText('Agent name'), { target: { value: 'Codex on my laptop' } });
    fireEvent.click(screen.getByLabelText('Web'));
    fireEvent.click(screen.getByTestId('agent-token-create'));
    await waitFor(() => expect(api.createAgentToken).toHaveBeenCalledWith({ harness: 'codex', label: 'Codex on my laptop', spaceIds: ['s1'], days: 90 }));
    expect(await screen.findByTestId('token-value')).toHaveValue('prism_secret_123');
    expect(screen.getByTestId('token-value')).toHaveFocus();
    expect(screen.getByTestId('token-value')).toHaveAccessibleDescription(/You won't see it again/);
    expect(screen.getByTestId('token-secret')).toHaveTextContent("You won't see it again");
    fireEvent.click(within(screen.getByTestId('token-secret')).getByText('Done'));
    expect(screen.queryByTestId('token-value')).toBeNull();
    expect(screen.getByRole('list', { name: 'Agent tokens' })).toHaveFocus();
  });

  it('should_bring_a_second_token_into_view_as_the_first_when_nobody_pressed_done', async () => {
    vi.mocked(api.createAgentToken).mockResolvedValueOnce({ ...agent, secret: 'first' }).mockResolvedValueOnce({ ...agent, secret: 'second' });
    render(<ApiTokens />);
    const create = await screen.findByTestId('agent-token-create');
    fireEvent.click(create);
    await waitFor(() => expect(screen.getByTestId('token-value')).toHaveValue('first'));
    create.focus();
    fireEvent.click(create);
    await waitFor(() => expect(screen.getByTestId('token-value')).toHaveValue('second'));
    expect(screen.getByTestId('token-value')).toHaveFocus();
  });

  it('should_send_no_spaces_when_none_is_chosen_which_means_every_space', async () => {
    vi.mocked(api.createAgentToken).mockResolvedValue({ ...agent, secret: 'x' });
    render(<ApiTokens />);
    await screen.findByRole('option', { name: 'Codex' });
    fireEvent.click(screen.getByTestId('agent-token-create'));
    await waitFor(() => expect(api.createAgentToken).toHaveBeenCalledWith({ harness: 'claude-code', label: undefined, spaceIds: undefined, days: 90 }));
  });

  it('should_revoke_an_agent_token', async () => {
    vi.mocked(api.deleteApiToken).mockResolvedValue({ deleted: true, id: 'a1' });
    render(<ApiTokens />);
    fireEvent.click(await screen.findByRole('button', { name: 'Revoke Codex Codex on my laptop' }));
    await waitFor(() => expect(api.deleteApiToken).toHaveBeenCalledWith('a1'));
    await waitFor(() => expect(screen.getByRole('list', { name: 'Agent tokens' })).toHaveFocus());
  });

  it('should_leave_the_focus_on_the_list_when_a_token_is_revoked_and_on_its_button_when_it_fails', async () => {
    vi.mocked(api.deleteApiToken).mockRejectedValueOnce(new Error('No connection')).mockResolvedValueOnce({ deleted: true, id: 'p1' });
    render(<ApiTokens />);
    const revoke = await screen.findByRole('button', { name: 'Revoke CI script' });
    revoke.focus();
    fireEvent.click(revoke);
    await waitFor(() => expect(useAppStore.getState().showToast).toHaveBeenCalledWith('No connection', 'error'));
    expect(revoke).toHaveFocus();
    fireEvent.click(revoke);
    await waitFor(() => expect(screen.getByRole('list', { name: 'API tokens' })).toHaveFocus());
  });

  it('should_give_done_and_revoke_a_finger_zone_that_done_takes_upwards_away_from_copy', async () => {
    vi.mocked(api.createApiToken).mockResolvedValue({ ...personal, secret: 'x' });
    render(<ApiTokens />);
    expect(await screen.findByRole('button', { name: 'Revoke CI script' })).toHaveClass('max-sm:touch-hit', 'pointer-coarse:touch-hit');
    fireEvent.submit(screen.getByRole('button', { name: 'New token' }));
    expect(await screen.findByRole('button', { name: 'Done' })).toHaveClass('max-sm:touch-hit', 'pointer-coarse:touch-hit', 'touch-hit-up');
  });

  it('should_connect_agents_with_the_token_in_a_file_never_in_a_command', async () => {
    render(<ApiTokens />);
    const connect = (await screen.findByTestId('connect-agent')).textContent;
    expect(connect).toContain('(umask 077; cat > ~/.config/prism/agent.token)');
    expect(connect).toContain('Then start a new session of the agent');
    expect(connect).toContain(`prism init --harness claude \\\n  --token-file ~/.config/prism/agent.token \\\n  --url ${window.location.origin}`);
    expect(screen.getByText('PRISM_TOKEN_FILE')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/PRISM_TOKEN(?!_FILE)/);
  });
});
