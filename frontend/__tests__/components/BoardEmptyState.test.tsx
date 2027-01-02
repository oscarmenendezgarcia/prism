/**
 * Unit tests for the BoardEmptyState component.
 * Covers rendering, accessibility, and CTA behaviour.
 * ADR-1: onboarding guide is shown when the active space has zero tasks.
 */

import { afterEach, describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BoardEmptyState } from '../../src/components/board/BoardEmptyState';
import { useAppStore } from '../../src/stores/useAppStore';
import { useAuthStore } from '../../src/stores/useAuthStore';

describe('BoardEmptyState — rendering', () => {
  it('opens the way to connect an agent from its step', async () => {
    render(<BoardEmptyState onCreateTask={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Connect one' }));
    expect(useAppStore.getState().accountDialog).toBe('connect');
    useAppStore.getState().closeAccountDialog();
  });

  it('renders the section with aria-labelledby pointing to the title id', () => {
    render(<BoardEmptyState onCreateTask={vi.fn()} />);
    const section = screen.getByRole('region', { name: 'Your board is empty' });
    expect(section).toBeInTheDocument();
  });

  it('renders title "Your board is empty"', () => {
    render(<BoardEmptyState onCreateTask={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'Your board is empty' })).toBeInTheDocument();
  });

  it('renders the subtitle paragraph', () => {
    render(<BoardEmptyState onCreateTask={vi.fn()} />);
    expect(screen.getByText(/Three steps to start/i)).toBeInTheDocument();
  });

  it('renders an ordered list with exactly 3 step items', () => {
    render(<BoardEmptyState onCreateTask={vi.fn()} />);
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(3);
  });

  it('renders step titles: Choose a space, Add an issue, Connect an agent', () => {
    render(<BoardEmptyState onCreateTask={vi.fn()} />);
    expect(screen.getByText('Choose a space')).toBeInTheDocument();
    expect(screen.getByText('Add an issue')).toBeInTheDocument();
    expect(screen.getByText('Connect an agent')).toBeInTheDocument();
  });

  it('renders step number circles 1, 2, 3', () => {
    render(<BoardEmptyState onCreateTask={vi.fn()} />);
    expect(screen.getByText('1')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
  });
});

describe('BoardEmptyState — CTA button', () => {
  it('renders a primary CTA button', () => {
    render(<BoardEmptyState onCreateTask={vi.fn()} />);
    expect(
      screen.getByRole('button', { name: /Add your first issue to start using Prism/i }),
    ).toBeInTheDocument();
  });

  it('CTA button label contains "Add first issue"', () => {
    render(<BoardEmptyState onCreateTask={vi.fn()} />);
    const btn = screen.getByRole('button', { name: /first issue/ });
    expect(btn).toHaveTextContent(/Add first issue/i);
  });

  it('calls onCreateTask once when CTA is clicked', async () => {
    const onCreateTask = vi.fn();
    render(<BoardEmptyState onCreateTask={onCreateTask} />);
    await userEvent.click(screen.getByRole('button', { name: /first issue/ }));
    expect(onCreateTask).toHaveBeenCalledOnce();
  });

  it('calls onCreateTask when CTA is activated via Enter key', async () => {
    const onCreateTask = vi.fn();
    render(<BoardEmptyState onCreateTask={onCreateTask} />);
    const btn = screen.getByRole('button', { name: /first issue/ });
    btn.focus();
    await userEvent.keyboard('{Enter}');
    expect(onCreateTask).toHaveBeenCalledOnce();
  });

  it('calls onCreateTask when CTA is activated via Space key', async () => {
    const onCreateTask = vi.fn();
    render(<BoardEmptyState onCreateTask={onCreateTask} />);
    const btn = screen.getByRole('button', { name: /first issue/ });
    btn.focus();
    await userEvent.keyboard(' ');
    expect(onCreateTask).toHaveBeenCalledOnce();
  });
});

describe('BoardEmptyState — by role', () => {
  const signIn = (role: string) => useAuthStore.setState({ status: { needsSetup: false, user: { id: 'u', name: 'Bea', email: '', role, active: true } } } as never);
  afterEach(() => useAuthStore.setState({ status: null }));

  it('gives a viewer no steps: they cannot take any', () => {
    signIn('viewer');
    render(<BoardEmptyState onCreateTask={vi.fn()} />);
    expect(screen.getByRole('region', { name: 'No issues here yet' })).toBeInTheDocument();
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('lets an admin make another space from its step, and nobody else', async () => {
    const openSpaceModal = vi.fn();
    useAppStore.setState({ openSpaceModal } as never);
    signIn('admin');
    const { unmount } = render(<BoardEmptyState onCreateTask={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'make another' }));
    expect(openSpaceModal).toHaveBeenCalledWith('create');
    unmount();
    signIn('member');
    render(<BoardEmptyState onCreateTask={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'make another' })).not.toBeInTheDocument();
    expect(screen.getByText(/open another from its name above/)).toBeInTheDocument();
  });
});

describe('BoardEmptyState — accessibility', () => {
  it('title has id="onboarding-title" for aria-labelledby', () => {
    const { container } = render(<BoardEmptyState onCreateTask={vi.fn()} />);
    const h2 = container.querySelector('#onboarding-title');
    expect(h2).not.toBeNull();
    expect(h2?.textContent).toBe('Your board is empty');
  });

  it('step body text is present for each step', () => {
    render(<BoardEmptyState onCreateTask={vi.fn()} />);
    expect(screen.getByText(/A board for each project or team/i)).toBeInTheDocument();
    expect(screen.getByText(/Say what you want built/i)).toBeInTheDocument();
    expect(screen.getByText(/you copy one line and paste it into your agent/i)).toBeInTheDocument();
    expect(screen.queryByText(/\bRun\b/)).not.toBeInTheDocument(); // Prism 2 runs no agents
  });
});
