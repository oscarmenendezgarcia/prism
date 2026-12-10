import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { TokensModal } from '../../src/components/modals/TokensModal';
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

describe('TokensModal — agents', () => {
  it('should_list_agent_tokens_apart_from_personal_ones', async () => {
    render(<TokensModal onClose={vi.fn()} />);
    const row = await screen.findByTestId('agent-token-row');
    expect(row).toHaveTextContent('Codex · Codex on my laptop');
    expect(row).toHaveTextContent('Web');
    expect(screen.getAllByTestId('token-row')).toHaveLength(1);
  });

  it('should_create_an_agent_token_and_show_the_secret_once', async () => {
    vi.mocked(api.createAgentToken).mockResolvedValue({ ...agent, secret: 'prism_secret_123' });
    render(<TokensModal onClose={vi.fn()} />);
    await screen.findByTestId('agent-token-row');
    await screen.findByRole('option', { name: 'Codex' });
    fireEvent.change(screen.getByTestId('agent-harness'), { target: { value: 'codex' } });
    fireEvent.change(screen.getByLabelText('Agent name'), { target: { value: 'Codex on my laptop' } });
    fireEvent.click(screen.getByLabelText('Web'));
    fireEvent.click(screen.getByTestId('agent-token-create'));
    await waitFor(() => expect(api.createAgentToken).toHaveBeenCalledWith({ harness: 'codex', label: 'Codex on my laptop', spaceIds: ['s1'], days: 90 }));
    expect(await screen.findByTestId('token-value')).toHaveValue('prism_secret_123');
    expect(screen.getByTestId('token-secret')).toHaveTextContent("You won't see it again");
    fireEvent.click(within(screen.getByTestId('token-secret')).getByText('Done'));
    expect(screen.queryByTestId('token-value')).toBeNull();
  });

  it('should_send_no_spaces_when_none_is_chosen_which_means_every_space', async () => {
    vi.mocked(api.createAgentToken).mockResolvedValue({ ...agent, secret: 'x' });
    render(<TokensModal onClose={vi.fn()} />);
    await screen.findByRole('option', { name: 'Codex' });
    fireEvent.click(screen.getByTestId('agent-token-create'));
    await waitFor(() => expect(api.createAgentToken).toHaveBeenCalledWith({ harness: 'claude-code', label: undefined, spaceIds: undefined, days: 90 }));
  });

  it('should_revoke_an_agent_token', async () => {
    vi.mocked(api.deleteApiToken).mockResolvedValue({ deleted: true, id: 'a1' });
    render(<TokensModal onClose={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Revoke Codex Codex on my laptop' }));
    await waitFor(() => expect(api.deleteApiToken).toHaveBeenCalledWith('a1'));
  });

  it('should_show_how_to_connect_through_mcp', async () => {
    render(<TokensModal onClose={vi.fn()} />);
    expect((await screen.findByTestId('mcp-snippet')).textContent).toMatch(/KANBAN_API_URL=.*\/api\/v1 PRISM_TOKEN=<the token> node mcp\/mcp-server\.js/);
  });
});
