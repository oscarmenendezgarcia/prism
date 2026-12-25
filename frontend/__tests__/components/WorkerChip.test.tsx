import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { WorkerChip } from '../../src/components/shared/WorkerChip';
import { workerStateText, workerView } from '../../src/utils/workers';
import type { IssueWait, WorkerIdentity } from '../../src/types';

const codex: WorkerIdentity = {
  harness: 'codex', harnessLabel: 'Codex', member: { id: 'm1', name: 'Pam' }, model: 'gpt-5.3-codex', label: 'Codex del portátil',
};

describe('WorkerChip', () => {
  it.each([
    ['working', 'Working'],
    ['blocked', 'Waiting for an answer'],
    ['answered', 'Answered, not resumed yet'],
    ['paused', 'Waiting'],
    ['stale', 'Last seen 28 min ago'],
  ] as const)('should_say_%s_in_words_not_only_in_colour', (view, text) => {
    const now = Date.now();
    const state = workerStateText(view, { lastSeenAt: new Date(now - 28 * 60_000).toISOString() }, now);
    render(<WorkerChip worker={codex} view={view} state={state} />);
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
    expect(workerView({ state: 'working', lastSeenAt: '2026-01-01T11:55:00Z' }, undefined, now)).toBe('working');
    expect(workerView({ state: 'working', lastSeenAt: '2026-01-01T11:40:00Z' }, undefined, now)).toBe('stale');
    expect(workerView({ state: 'blocked', lastSeenAt: '2026-01-01T11:00:00Z' }, undefined, now)).toBe('blocked');
  });

  it('should_tell_a_question_from_its_answer_and_from_a_process_while_blocked', () => {
    const wait = (kind: IssueWait['kind']): IssueWait => ({ kind, member: null, from: codex.member, text: 'Tests', since: '' });
    const blocked = { state: 'blocked', lastSeenAt: '2026-01-01T11:00:00Z' } as const;
    expect(workerView(blocked, wait('process'), now)).toBe('paused');
    expect(workerView(blocked, wait('question'), now)).toBe('blocked');
    expect(workerView(blocked, wait('answered'), now)).toBe('answered');
    expect(workerView({ ...blocked, state: 'working', lastSeenAt: '2026-01-01T11:59:00Z' }, undefined, now)).toBe('working');
  });
});
