/**
 * Who has to review an issue. Choosing someone asks them at once, and the issue goes to review.
 */

import type { Task } from '@/types';
import * as api from '@/api/client';
import { Select } from '@/components/shared/Select';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { mayAnswer } from '@/utils/waits';

interface ReviewerSelectProps {
  id: string;
  task: Task;
  spaceId: string;
  /** How it looks, with somebody and with nobody. */
  className: string;
  emptyClassName: string;
  onChanged: () => void;
}

export function ReviewerSelect({ id, task, spaceId, className, emptyClassName, onChanged }: ReviewerSelectProps) {
  const people = useAuthStore((s) => s.people);
  const showToast = useAppStore((s) => s.showToast);
  const me = useAuthStore((s) => s.status?.user);
  const review = task.waitingFor?.kind === 'review' ? task.waitingFor : null;
  const reviewer = review?.member;
  // Only who asked for a review, or may approve it, gives it to someone else.
  const isOthers = review !== null && review.from.id !== me?.id && !mayAnswer(review, me);
  const options = people.filter((p) => p.active && p.role !== 'viewer');

  const ask = async (name: string) => {
    try {
      await api.askReview(spaceId, task.id, name);
      showToast(`Waiting for ${name} to review`, 'success');
      onChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'The review could not be asked for', 'error');
    }
  };

  return (
    <Select
      inset={0}
      id={id}
      value={reviewer?.name ?? ''}
      onChange={(e) => void ask(e.target.value)}
      // Its agent hands it in; what is done has nothing to review.
      disabled={Boolean(task.worker) || task.category === 'done' || isOthers}
      className={reviewer ? className : emptyClassName}
    >
      {!reviewer && <option value="">None</option>}
      {reviewer && !options.some((p) => p.name === reviewer.name) && <option value={reviewer.name}>{reviewer.name}</option>}
      {options.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
    </Select>
  );
}
