/**
 * What the ⌘K bar's model suggests: one sentence, the issue it is about, and the button that
 * accepts it. A new issue shows as a form, since the title is what the model gets wrong most.
 */

import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { AssigneeSelect } from '@/components/shared/AssigneeSelect';
import { Button } from '@/components/shared/Button';
import { FIELD, FIELD_LABEL } from '@/components/shared/fieldClasses';
import { LabelsInput } from '@/components/shared/LabelsInput';
import { MarkdownViewer } from '@/components/shared/MarkdownViewer';
import { Select } from '@/components/shared/Select';
import type { BarState, Suggestion } from '@/hooks/useCommandBar';
import { useAppStore } from '@/stores/useAppStore';
import { describeChange } from '@/utils/commandBar';
import { PRIORITIES, TITLE_MAX, TYPES } from '@/utils/issues';
import { isTouch } from '@/utils/platform';
import type { BarIssue, ChangeAction, NewIssueFields, Priority, Status, TaskType } from '@/types';

/** Under a finger, the buttons that decide are as tall as a thumb. */
const DECIDE = 'pointer-coarse:h-touch max-sm:flex-1';
const NO_STATUSES: Status[] = [];
/** Too soon to have read it: an Enter this early was meant for the question. */
const READING_MS = 400;

/** What is left out of a new issue when it is empty, as in its usual form. */
const EMPTY_IS_NONE = ['assigned', 'description', 'labels'] as const;

/** The fields as they are sent: the title trimmed, and without the optional ones that were emptied. */
function readFields(fields: NewIssueFields, suggested: NewIssueFields): NewIssueFields {
  const clean = { ...fields, title: fields.title.trim() };
  for (const name of EMPTY_IS_NONE) if (!clean[name]?.length && clean[name] !== suggested[name]) delete clean[name];
  return clean;
}

function NewIssueForm({ fields, onChange, titleRef }: {
  fields: NewIssueFields;
  onChange: (change: Partial<NewIssueFields>) => void;
  titleRef: React.RefObject<HTMLInputElement | null>;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-3">
      <div>
        <label htmlFor={`${id}-title`} className={FIELD_LABEL}>Title</label>
        <input
          ref={titleRef} id={`${id}-title`} type="text" className={FIELD} maxLength={TITLE_MAX} autoComplete="off" required
          value={fields.title} onChange={(e) => onChange({ title: e.target.value })}
        />
      </div>
      <div className="grid grid-cols-2 gap-3 items-start">
        <div>
          <label htmlFor={`${id}-type`} className={FIELD_LABEL}>Type</label>
          <Select id={`${id}-type`} inset={3} wrapperClassName="w-full" className={FIELD} value={fields.type} onChange={(e) => onChange({ type: e.target.value as TaskType })}>
            {TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </Select>
        </div>
        <div>
          <label htmlFor={`${id}-priority`} className={FIELD_LABEL}>Priority</label>
          <Select id={`${id}-priority`} inset={3} wrapperClassName="w-full" className={FIELD} value={fields.priority ?? 'medium'} onChange={(e) => onChange({ priority: e.target.value as Priority })}>
            {PRIORITIES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </Select>
        </div>
        <div>
          <label htmlFor={`${id}-assigned`} className={FIELD_LABEL}>Assignee</label>
          <AssigneeSelect id={`${id}-assigned`} inset={3} wrapperClassName="w-full" className={FIELD} value={fields.assigned ?? ''} onChange={(assigned) => onChange({ assigned })} />
        </div>
        <div>
          <label htmlFor={`${id}-labels`} className={FIELD_LABEL}>Labels</label>
          <LabelsInput id={`${id}-labels`} labels={fields.labels ?? []} onChange={(labels) => onChange({ labels })} inputClassName={FIELD} />
        </div>
      </div>
      <div>
        <label htmlFor={`${id}-description`} className={FIELD_LABEL}>Description</label>
        <textarea
          id={`${id}-description`} rows={2} className={`${FIELD} resize-none`} placeholder="Add a description…"
          value={fields.description ?? ''} onChange={(e) => onChange({ description: e.target.value })}
        />
      </div>
    </div>
  );
}

/** The issue it is about, by its key and title, and what would change of it. */
function IssueBefore({ issue, children }: { issue: BarIssue; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 rounded-note bg-surface-sunken px-3.5 py-3">
      <p className="text-sm text-text-primary break-words">
        {issue.key && <span className="font-mono text-xs text-text-secondary mr-2">{issue.key}</span>}
        {issue.title}
      </p>
      {children}
    </div>
  );
}

interface CommandBarSuggestionProps {
  state: Extract<BarState, { step: 'suggested' }>;
  onAccept: (suggestion: Suggestion, action: ChangeAction) => void;
  onAskAgain: () => void;
  onCancel: () => void;
}

export function CommandBarSuggestion({ state, onAccept, onAskAgain, onCancel }: CommandBarSuggestionProps) {
  const { suggestion, accepting, error, spaceId } = state;
  const { action, issue } = suggestion;
  const statuses = useAppStore((s) => s.spaces.find((sp) => sp.id === spaceId)?.statuses) ?? NO_STATUSES;
  const change = describeChange(action, issue, statuses);
  const [fields, setFields] = useState<NewIssueFields | null>(() => {
    if (action.tool !== 'kanban_create_task') return null;
    const { spaceId: _, ...suggested } = action.args;
    return suggested;
  });
  const sentenceId = useId();
  const sentenceRef = useRef<HTMLHeadingElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const decideRef = useRef<HTMLButtonElement>(null);
  const shownAt = useRef(0);
  const over = error?.over ?? false;

  // The answer takes the focus, on what comes next: the title to check, or the button. Under a
  // finger, the sentence: a field would bring its keyboard over what there is to read.
  useEffect(() => {
    shownAt.current = performance.now();
    (isTouch() ? sentenceRef.current : titleRef.current ?? decideRef.current)?.focus();
  }, [over]);

  const missingTitle = fields !== null && !fields.title.trim();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (over) return onAskAgain();
    if (change.already) return onCancel();
    if (accepting || missingTitle) return;
    onAccept(suggestion, action.tool === 'kanban_create_task' && fields ? { ...action, args: { spaceId, ...readFields(fields, action.args) } } : action);
  };

  // Enter held down, or pressed again, since asking must not accept what nobody has read.
  const ignoreEarlyEnter = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && (e.repeat || performance.now() - shownAt.current < READING_MS)) e.preventDefault();
  };

  const decide = over ? 'Ask again' : change.already ? 'Got it' : accepting ? 'Working…' : change.accept;

  return (
    <form onSubmit={submit} onKeyDown={ignoreEarlyEnter} noValidate aria-labelledby={sentenceId} className="flex flex-col min-h-0">
      <div className="flex flex-col gap-3 px-4 pt-3 pb-4 overflow-y-auto">
        <h2 ref={sentenceRef} id={sentenceId} tabIndex={-1} className="outline-none text-base font-bold text-text-primary tracking-tight break-words">{change.already ?? change.sentence}</h2>
        {fields && <NewIssueForm fields={fields} titleRef={titleRef} onChange={(next) => setFields({ ...fields, ...next })} />}
        {issue && (
          <IssueBefore issue={issue}>
            {!change.already && change.to !== undefined && (
              <p className="text-sm text-text-secondary break-words">
                {change.from} <span aria-hidden="true">→</span><span className="sr-only">to</span>{' '}
                <b className="font-semibold text-text-primary">{change.to}</b>
              </p>
            )}
            {action.tool === 'kanban_add_comment' && <MarkdownViewer content={action.args.text} variant="comment" />}
          </IssueBefore>
        )}
      </div>
      <div className="flex flex-col gap-3 px-4 py-3 border-t border-border-subtle">
        {(error || missingTitle) && (
          <p role="alert" className="text-sm text-error">{error?.message ?? 'It needs a title.'}</p>
        )}
        <div className="flex justify-end gap-2">
          {!change.already && <Button type="button" variant="ghost" className={DECIDE} onClick={onCancel}>Cancel</Button>}
          <Button ref={decideRef} type="submit" className={DECIDE} aria-describedby={sentenceId} aria-disabled={accepting || missingTitle} aria-busy={accepting}>
            {decide}
          </Button>
        </div>
      </div>
    </form>
  );
}
