import React from 'react';
import { TEXT_ACTION } from '@/components/shared/actionList';
import { Button } from '@/components/shared/Button';
import { useAppStore } from '@/stores/useAppStore';
import { useCanEdit, useIsAdmin } from '@/stores/useAuthStore';

export interface BoardEmptyStateProps {
  onCreateTask: () => void;
}

interface StepProps {
  n: number;
  icon: string;
  title: string;
  body: React.ReactNode;
  className?: string;
}

function Step({ n, icon, title, body, className = '' }: StepProps) {
  return (
    <li className={`flex gap-3 animate-fade-in-up ${className}`}>
      <div
        className="flex-shrink-0 mt-0.5 w-5 h-5 rounded-full bg-primary/10 text-primary text-[11px] font-semibold flex items-center justify-center"
        aria-hidden="true"
      >
        {n}
      </div>
      <div className="flex-1 min-w-0 pb-4 border-b border-border last:border-0">
        <div className="flex items-center gap-1.5 mb-0.5">
          <span className="material-symbols-outlined text-[15px] text-text-tertiary" aria-hidden="true">
            {icon}
          </span>
          <span className="text-sm font-medium text-text-primary">{title}</span>
        </div>
        <p className="text-xs text-text-secondary leading-relaxed">{body}</p>
      </div>
    </li>
  );
}

export function BoardEmptyState({ onCreateTask }: BoardEmptyStateProps) {
  const canEdit = useCanEdit();
  const isAdmin = useIsAdmin();
  const openSpaceModal = useAppStore((s) => s.openSpaceModal);
  const openAccountDialog = useAppStore((s) => s.openAccountDialog);

  if (!canEdit) {
    return (
      <section aria-labelledby="onboarding-title" className="flex flex-1 flex-col items-center justify-center gap-2 px-8 py-12 text-center">
        <h2 id="onboarding-title" className="text-2xl font-semibold text-text-primary tracking-tight leading-tight">No issues here yet</h2>
        <p className="text-sm text-text-secondary leading-relaxed">What your team adds to this space shows up here.</p>
      </section>
    );
  }

  const steps: StepProps[] = [
    {
      n: 1,
      icon: 'dashboard',
      title: 'Choose a space',
      body: isAdmin ? (
        <>
          A board for each project or team. Use this one, or{' '}
          <button type="button" className={`${TEXT_ACTION} text-primary underline underline-offset-2`} onClick={() => openSpaceModal('create')}>make another</button>.
        </>
      ) : 'A board for each project or team. Use this one, or open another from its name above.',
      className: '[animation-delay:120ms]',
    },
    {
      n: 2,
      icon: 'add_task',
      title: 'Add an issue',
      body: 'Say what you want built, fixed or found out.',
      className: '[animation-delay:190ms]',
    },
    {
      n: 3,
      icon: 'smart_toy',
      title: 'Connect an agent',
      body: (
        <>
          <button type="button" className={`${TEXT_ACTION} text-primary underline underline-offset-2`} onClick={() => openAccountDialog('connect')}>Connect one</button>: you copy one line and paste it into your agent.
        </>
      ),
      className: '[animation-delay:260ms]',
    },
  ];

  return (
    <section
      aria-labelledby="onboarding-title"
      className="flex flex-1 items-center justify-center px-8 py-12"
    >
      {/* Split layout: left 40% / right 60% on md+, stacked on mobile */}
      <div className="w-full max-w-3xl grid grid-cols-1 md:grid-cols-[2fr_3fr] gap-10 md:gap-16 items-start">

        {/* Left — headline + CTA */}
        <div className="flex flex-col gap-6 md:pt-1">
          <div className="animate-fade-in-up">
            <h2
              id="onboarding-title"
              className="text-2xl sm:text-3xl font-semibold text-text-primary tracking-tight leading-tight"
            >
              Your board is empty
            </h2>
            <p className="mt-2 text-sm text-text-secondary leading-relaxed">
              Three steps to start.
            </p>
          </div>

          <div className="animate-fade-in-up">
            <Button
              variant="primary"
              onClick={onCreateTask}
              aria-label="Add your first issue to start using Prism"
              className="min-h-[44px]"
            >
              <span className="material-symbols-outlined text-lg" aria-hidden="true">add</span>
              Add first issue
            </Button>
          </div>
        </div>

        {/* Right — steps */}
        <ol className="flex flex-col gap-0">
          {steps.map((step) => <Step key={step.n} {...step} />)}
        </ol>

      </div>
    </section>
  );
}
