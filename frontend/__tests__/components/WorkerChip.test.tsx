import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { WorkerChip } from '../../src/components/shared/WorkerChip';
import { workerView } from '../../src/utils/workers';
import type { WorkerIdentity } from '../../src/types';

const codex: WorkerIdentity = {
  harness: 'codex', harnessLabel: 'Codex', member: { id: 'm1', name: 'Pam' }, model: 'gpt-5.3-codex', label: 'Codex del portátil',
};

describe('WorkerChip', () => {
  it.each([
    ['working', 'Working'],
    ['blocked', 'Waiting for you'],
    ['stale', 'No signal'],
  ] as const)('should_say_%s_in_words_not_only_in_colour', (view, text) => {
    render(<WorkerChip worker={codex} view={view} />);
    const chip = screen.getByTestId('worker-chip');
    expect(chip).toHaveAttribute('data-state', view);
    expect(screen.getByText(`Codex · Pam, ${text}`)).toBeInTheDocument();
    expect(chip.getAttribute('title')).toContain(text);
    expect(screen.getByTestId('worker-dot')).toBeInTheDocument();
  });

  it('should_show_no_dot_when_it_is_authorship', () => {
    render(<WorkerChip worker={codex} />);
    expect(screen.queryByTestId('worker-dot')).toBeNull();
    expect(screen.getByTestId('worker-chip')).toHaveAttribute('data-state', 'authorship');
    expect(screen.getByText('Codex · Pam, Delivered')).toBeInTheDocument();
  });

  it('should_put_model_and_label_in_the_tooltip', () => {
    render(<WorkerChip worker={codex} view="working" details={['since 11:02']} />);
    const title = screen.getByTestId('worker-chip').getAttribute('title')!;
    expect(title).toContain('gpt-5.3-codex');
    expect(title).toContain('Codex del portátil');
    expect(title).toContain('since 11:02');
  });

  it('should_fall_back_to_the_neutral_mark_for_an_unknown_harness', () => {
    render(<WorkerChip worker={{ ...codex, harness: 'zzz' as never }} view="working" compact />);
    expect(screen.getByTestId('worker-mark')).toHaveTextContent('?');
  });
});

describe('workerView', () => {
  const now = Date.parse('2026-01-01T12:00:00Z');
  it('should_be_stale_only_when_working_and_quiet_for_ten_minutes', () => {
    expect(workerView({ state: 'working', lastSeenAt: '2026-01-01T11:55:00Z' }, now)).toBe('working');
    expect(workerView({ state: 'working', lastSeenAt: '2026-01-01T11:40:00Z' }, now)).toBe('stale');
    expect(workerView({ state: 'blocked', lastSeenAt: '2026-01-01T11:00:00Z' }, now)).toBe('blocked');
  });
});

describe('WorkerLineCompact', () => {
  it('should_keep_the_chip_whole_and_put_the_reason_on_its_own_line', async () => {
    const { WorkerLineCompact } = await import('../../src/components/board/WorkerLine');
    const worker = { ...codex, state: 'blocked', blockedReason: 'Show "insufficient funds" to the customer, or a generic decline? Asked in my session.', claimedAt: new Date().toISOString(), lastSeenAt: new Date().toISOString(), expiresAt: new Date().toISOString() };
    render(<WorkerLineCompact task={{ id: 't1', title: 'x', worker } as never} />);
    const chip = screen.getByTestId('worker-chip');
    expect(chip.className).toContain('flex-shrink-0');
    expect(chip.className).not.toContain('min-w-0');
    const state = screen.getByTestId('worker-line-compact-state');
    expect(chip.contains(state)).toBe(false);
    expect(state.className).toContain('line-clamp-2');
  });
});
