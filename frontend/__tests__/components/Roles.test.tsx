import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { Header } from '../../src/components/layout/Header';
import { TaskCard } from '../../src/components/board/TaskCard';
import { TeamModal } from '../../src/components/modals/TeamModal';
import { UserMenu } from '../../src/components/layout/UserMenu';
import { CommentsSection } from '../../src/components/board/CommentsSection';
import { BoardEmptyState } from '../../src/components/board/BoardEmptyState';
import { SpaceTabs } from '../../src/components/layout/SpaceTabs';
import { AssigneeSelect } from '../../src/components/shared/AssigneeSelect';
import { forgetHarnessList as forgetHarnesses } from '../../src/utils/harnessList';
import { useAuthStore } from '../../src/stores/useAuthStore';
import { useAppStore } from '../../src/stores/useAppStore';
import * as api from '../../src/api/client';
import type { Role, Task, User } from '../../src/types';

const person = (role: Role, id = 'me'): User => ({ id, name: 'Ana López', email: 'ana@example.com', role, active: true });
const signIn = (role: Role) => useAuthStore.setState({ status: { needsSetup: false, user: person(role) }, failed: false });

const TASK: Task = { id: 't1', key: 'WEB-1', title: 'An issue', type: 'chore', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' } as Task;

beforeEach(() => {
  vi.restoreAllMocks();
  useAppStore.setState({ spaces: [], activeSpaceId: 'default', showToast: vi.fn() } as never);
});

describe('what each role sees', () => {
  it('a viewer gets no New issue, and an empty board offers nothing to add', () => {
    signIn('viewer');
    render(<><Header /><BoardEmptyState onCreateTask={() => {}} /></>);
    expect(screen.queryByRole('button', { name: /add new issue/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /add your first issue/i })).not.toBeInTheDocument();
  });

  it('a member gets New issue', () => {
    signIn('member');
    render(<Header />);
    expect(screen.getByRole('button', { name: /add new issue/i })).toBeInTheDocument();
  });

  it('a viewer cannot drag a card, and its menu only copies the link', () => {
    signIn('viewer');
    render(<TaskCard task={TASK} column="todo" />);
    expect(screen.getByTestId('task-card')).toHaveAttribute('draggable', 'false');
    fireEvent.click(screen.getByTestId('more'));
    expect(within(screen.getByRole('menu')).getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['linkCopy link']);
    expect(screen.queryByRole('menuitemradio')).not.toBeInTheDocument();
  });

  it.each([
    ['member', { createdBy: 'me' }, true],
    ['member', { createdBy: 'someone' }, false],
    ['member', {}, false],
    ['admin', { createdBy: 'someone' }, true],
    ['admin', {}, true],
  ] as const)('a %s with %j can delete: %s', (role, over, expected) => {
    signIn(role);
    render(<TaskCard task={{ ...TASK, ...over }} column="todo" />);
    fireEvent.click(screen.getByTestId('more'));
    expect(screen.queryByRole('menuitem', { name: /delete/i }) !== null).toBe(expected);
  });

  it('a viewer reads comments and cannot write one', () => {
    signIn('viewer');
    const props = { spaceId: 's', taskId: 't', onCommentCreated: vi.fn() };
    const comments = [{ id: 'c', author: 'Bea', text: 'Which one?', type: 'question' as const, resolved: false, createdAt: '2026-01-01T00:00:00Z' }];
    render(<CommentsSection {...props} comments={comments} />);
    expect(screen.getByText('Which one?')).toBeInTheDocument();
    expect(screen.queryByTestId('add-comment-form')).not.toBeInTheDocument();
  });

  it('only an admin finds Team in the menu', () => {
    signIn('member');
    render(<UserMenu />);
    fireEvent.click(screen.getByTestId('user-menu'));
    expect(screen.queryByRole('menuitem', { name: /team/i })).not.toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /sign out/i })).toBeInTheDocument();
  });
});

describe('the tabs of spaces', () => {
  const SPACE = { id: 's', name: 'Web', pinned: true, createdAt: '', updatedAt: '' };
  beforeEach(() => useAppStore.setState({ spaces: [SPACE], activeSpaceId: 's' } as never));

  it('offer options to an admin only', () => {
    signIn('member');
    const { unmount } = render(<SpaceTabs />);
    expect(screen.queryByRole('button', { name: /^Options for / })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New space' })).not.toBeInTheDocument();
    unmount();
    signIn('admin');
    render(<SpaceTabs />);
    expect(screen.queryAllByRole('button', { name: 'New space' }).length).toBeGreaterThan(0);
  });
});

describe('TeamModal', () => {
  const mockTeam = (users: User[] = [person('admin'), { ...person('member', 'b'), name: 'Bea Ruiz', email: 'bea@example.com' }]) => {
    vi.spyOn(api, 'getUsers').mockResolvedValue(users);
    vi.spyOn(api, 'getInvites').mockResolvedValue([{ id: 'i', email: 'dani@example.com', role: 'viewer', expiresAt: '2030-01-01T00:00:00Z' }]);
    vi.spyOn(api, 'getUnlinkedAssignees').mockResolvedValue([]);
  };

  beforeEach(() => signIn('admin'));

  it('lists people and invitations, and you cannot deactivate yourself', async () => {
    mockTeam();
    render(<TeamModal onClose={() => {}} />);
    expect(await screen.findByText('Bea Ruiz')).toBeInTheDocument();
    expect(screen.getByText('Ana López (you)')).toBeInTheDocument();
    expect(screen.getByText('dani@example.com')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Deactivate' })).toHaveLength(1);
  });

  it('inviting shows a whole link to hand over', async () => {
    mockTeam();
    const create = vi.spyOn(api, 'createInvite').mockResolvedValue({ id: 'n', email: 'eva@example.com', role: 'member', expiresAt: '', path: '/invite/tok' });
    render(<TeamModal onClose={() => {}} />);
    await screen.findByText('Bea Ruiz');
    fireEvent.change(screen.getByLabelText('Email to invite'), { target: { value: 'eva@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Invite' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith('eva@example.com', 'member'));
    expect(await screen.findByTestId('link-value')).toHaveValue(`${window.location.origin}/invite/tok`);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByRole('list', { name: 'People and invites' })).toHaveFocus();
  });

  it('a new link for a pending invitation keeps its email and role', async () => {
    mockTeam();
    const create = vi.spyOn(api, 'createInvite').mockResolvedValue({ id: 'n', email: 'dani@example.com', role: 'viewer', expiresAt: '', path: '/invite/tok2' });
    render(<TeamModal onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'New link' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith('dani@example.com', 'viewer'));
  });

  it('changes a role, and says why if the server refuses', async () => {
    mockTeam();
    const update = vi.spyOn(api, 'updateUser').mockRejectedValue(new api.ApiError('This is the last admin.', 409, 'LAST_ADMIN'));
    const showToast = vi.fn();
    useAppStore.setState({ showToast } as never);
    render(<TeamModal onClose={() => {}} />);
    expect(await screen.findByLabelText('Role of Ana López')).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Role of Bea Ruiz'), { target: { value: 'viewer' } });
    await waitFor(() => expect(update).toHaveBeenCalledWith('b', { role: 'viewer' }));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith('This is the last admin.', 'error'));
    await waitFor(() => expect(screen.getByLabelText('Role of Bea Ruiz')).toHaveValue('member'));
  });

  it('gives the issues of an old name to the person it was', async () => {
    mockTeam();
    vi.spyOn(api, 'getUnlinkedAssignees').mockResolvedValue(['Beatriz']);
    const claim = vi.spyOn(api, 'claimAssignee').mockResolvedValue({ moved: 3 });
    render(<TeamModal onClose={() => {}} />);
    fireEvent.change(await screen.findByLabelText('Who Beatriz is'), { target: { value: 'b' } });
    await waitFor(() => expect(claim).toHaveBeenCalledWith('b', 'Beatriz'));
  });

  it('a deactivated account can come back', async () => {
    mockTeam([person('admin'), { ...person('member', 'b'), name: 'Bea Ruiz', active: false }]);
    const update = vi.spyOn(api, 'updateUser').mockResolvedValue(person('member', 'b'));
    render(<TeamModal onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Reactivate' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith('b', { active: true }));
  });
});

describe('AssigneeSelect', () => {
  const space = (agents: object) => ({ id: 's', name: 'Web', hooks: { checkCommand: null, autoPr: false, agents }, createdAt: '', updatedAt: '' });
  const ACTIVE = { ...person('member', 'b'), name: 'Bea Ruiz' };
  const GONE = { ...person('member', 'c'), name: 'Carlos Mena', active: false };

  beforeEach(() => {
    useAuthStore.setState({ people: [ACTIVE, GONE], loadPeople: vi.fn() } as never);
    useAppStore.setState({ spaces: [space({ claude: { enabled: true } })], activeSpaceId: 's' } as never);
  });

  const options = () => (screen.getByRole('combobox') as HTMLSelectElement);
  const option = (text: string) => screen.getByRole('option', { name: text }) as HTMLOptionElement;

  const serve = (harnesses: Array<{ id: string; label: string }>, executor = false) => {
    forgetHarnesses();
    vi.spyOn(api, 'getWorkerHarnesses').mockResolvedValue({ harnesses, executor } as never);
  };

  it('lists active people and the harnesses of the server, without «Other»', async () => {
    serve([{ id: 'codex', label: 'Codex' }, { id: 'aider', label: 'Aider' }, { id: 'other', label: 'Other' }]);
    render(<AssigneeSelect id="a" value="" onChange={() => {}} />);
    expect(option('Bea Ruiz')).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Carlos Mena' })).not.toBeInTheDocument();
    expect(await screen.findByRole('option', { name: 'Aider' })).toBeInTheDocument();
    expect(option('Codex')).toHaveValue('Codex');
    expect(screen.queryByRole('option', { name: 'Other' })).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Run by Prism' })).not.toBeInTheDocument();
  });

  it('shows agents Prism runs only where this server runs them, and they are on', async () => {
    serve([{ id: 'codex', label: 'Codex' }], true);
    render(<AssigneeSelect id="a" value="" onChange={() => {}} />);
    const group = await screen.findByRole('group', { name: 'Run by Prism' });
    expect(group).toHaveTextContent('Claude Code');
    expect(group).not.toHaveTextContent('Hermes');
  });

  it('reads an issue for a harness as that harness, however it was written', async () => {
    serve([{ id: 'codex', label: 'Codex' }, { id: 'opencode', label: 'OpenCode' }]);
    render(<AssigneeSelect id="a" value="opencode" onChange={() => {}} />);
    await screen.findByRole('option', { name: 'OpenCode' });
    expect(options()).toHaveValue('OpenCode');
    expect(screen.queryByRole('option', { name: /no account/ })).not.toBeInTheDocument();
  });

  it('keeps showing someone who left, or a name from before accounts, as what it is', () => {
    serve([]);
    render(<AssigneeSelect id="a" value="Carlos Mena" onChange={() => {}} />);
    expect(options()).toHaveValue('Carlos Mena');
    expect(option('Carlos Mena (no account)')).toBeInTheDocument();
  });

  it('keeps an agent Prism runs that was turned off, so that the issue still reads right', async () => {
    serve([{ id: 'hermes', label: 'Hermes' }], true);
    render(<AssigneeSelect id="a" value="hermes" onChange={() => {}} />);
    expect(await screen.findByRole('option', { name: 'Hermes (off here)' })).toBeInTheDocument();
    expect(options()).toHaveValue('hermes');
  });
});
