/**
 * Beside a document on its page: how it is linked to the issues of the space. For a source, how
 * its issues are going, grouped by status; for a result, the issue that made it and where that
 * issue came from; for anything else, that nothing uses it yet. Every issue opens.
 */

import React, { useRef } from 'react';
import { ArtifactIconTile, ProgressBar, ProgressLegend, SECTION_LABEL, StatusDot, doneLabel, useSpaceStatuses } from '@/components/artifacts/ArtifactProgress';
import { orderOf, useCardMotion } from '@/hooks/useCardMotion';
import { useKeepPlace } from '@/hooks/useKeepPlace';
import { assigneeLabel } from '@/utils/agents';
import { artifactTypeLabel, countByStatus, groupByStatus, statusOf } from '@/utils/artifacts';
import type { ArtifactCard, ArtifactDetail } from '@/types';

const LABEL = 'text-xs font-medium text-text-secondary';

interface ArtifactLinksProps {
  artifact: ArtifactDetail;
  /** The issue this page was opened from, marked as such. */
  cameFrom: string | null;
  onOpenIssue: (card: ArtifactCard) => void;
  onOpenArtifact: (id: string) => void;
}

/** An issue as a row: its dot, its title, and «KEY · Status · who · made what». */
export function IssueRow({ card, cameFrom, onOpen }: { card: ArtifactCard; cameFrom: boolean; onOpen: () => void }) {
  const statuses = useSpaceStatuses();
  const status = statusOf(card.statusId, card.category, statuses);
  const meta = [
    card.key,
    status.name,
    card.assigned ? assigneeLabel(card.assigned) : null,
    card.results.length > 0 ? `made ${card.results.map((r) => r.name).join(', ')}` : null,
  ].filter(Boolean).join(' · ');
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={cameFrom || undefined}
      data-testid="artifact-issue"
      className={`w-full flex items-start gap-2.5 px-2.5 py-2 scroll-my-1 rounded-xl text-left focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-fast ${
        cameFrom ? 'bg-primary/10 hover:bg-primary/15' : 'hover:bg-surface-variant'
      }`}
    >
      <StatusDot statusId={card.statusId} category={card.category} className="w-2 h-2 mt-1.5" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-text-primary truncate">{card.title}</span>
        <span className="block text-[11px] text-text-tertiary break-words">{meta}</span>
      </span>
      {cameFrom ? (
        <span className="text-[11.5px] font-bold text-on-primary-container flex-shrink-0 mt-0.5">You came from here</span>
      ) : (
        <span className="material-symbols-outlined text-[18px] leading-none text-text-tertiary flex-shrink-0 mt-0.5" aria-hidden="true">chevron_right</span>
      )}
    </button>
  );
}

export function ArtifactLinks({ artifact, cameFrom, onOpenIssue, onOpenArtifact }: ArtifactLinksProps) {
  const statuses = useSpaceStatuses();
  const { cards, producer } = artifact;
  const counts = countByStatus(cards.tasks);
  const groups = groupByStatus(cards.tasks, statuses);
  const root = useRef<HTMLDivElement>(null);
  const byStatus = Object.fromEntries(groups.map(({ status, items }) => [status.id, items]));
  useKeepPlace(root, orderOf(byStatus));
  useCardMotion(root, byStatus, artifact.id);

  if (!producer && cards.total === 0) {
    return (
      <section className="flex flex-col gap-1.5" aria-labelledby="artifact-links-none" data-testid="artifact-links">
        <h2 id="artifact-links-none" className={LABEL}>Linked issues</h2>
        <p className="text-sm text-text-secondary">No issue uses this file yet. Make it the source of an issue and it will show here with its status.</p>
      </section>
    );
  }

  return (
    <div ref={root} className="flex flex-col gap-6" data-testid="artifact-links">
      {producer && (
        <section className="flex flex-col gap-2" aria-labelledby="artifact-result-of">
          <h2 id="artifact-result-of" className={LABEL}>Result of</h2>
          <IssueRow card={producer} cameFrom={producer.id === cameFrom} onOpen={() => onOpenIssue(producer)} />
          {producer.source && (
            <>
              <h2 className={`${LABEL} mt-2`}>That issue comes from</h2>
              <button
                type="button"
                onClick={() => onOpenArtifact(producer.source!.id)}
                data-testid="artifact-comes-from"
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left hover:bg-surface-variant focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-fast"
              >
                <ArtifactIconTile name={producer.source.name} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-text-primary truncate">{producer.source.name}</span>
                  <span className="block text-[11px] text-text-tertiary">
                    {artifactTypeLabel(producer.source.name)} · {producer.source.done} of {producer.source.total} issues done
                  </span>
                </span>
                <span className="material-symbols-outlined text-[18px] leading-none text-text-tertiary flex-shrink-0" aria-hidden="true">chevron_right</span>
              </button>
            </>
          )}
        </section>
      )}

      {cards.total > 0 && (
        <section className="flex flex-col gap-3" aria-labelledby="artifact-issues-from">
          <div className="flex flex-col gap-2">
            <h2 id="artifact-issues-from" className={LABEL}>Issues from this document</h2>
            <p className="text-xl font-extrabold tracking-[-0.02em] text-text-primary" data-testid="artifact-progress">{doneLabel(cards.done, cards.total)}</p>
            <ProgressBar counts={counts} size="full" />
            <ProgressLegend counts={counts} />
          </div>
          {groups.map(({ status, items }) => (
            <section key={status.id} aria-label={`${status.name}, ${items.length}`} data-testid="artifact-issue-group">
              <h3 className={`${SECTION_LABEL} px-2 mb-1`} aria-hidden="true">
                {status.name} <span className="ml-1 text-text-secondary">{items.length}</span>
              </h3>
              <ul className="flex flex-col">
                {items.map((card) => (
                  // Paper under it, for when it travels over the others.
                  <li key={card.id} data-id={card.id} data-column={status.id} className="list-none rounded-xl bg-background">
                    <IssueRow card={card} cameFrom={card.id === cameFrom} onOpen={() => onOpenIssue(card)} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </section>
      )}
    </div>
  );
}

/** On a phone, the bar at the bottom that opens the links in a sheet. */
export function LinksBar({ artifact, isOpen, onOpen }: { artifact: ArtifactDetail; isOpen: boolean; onOpen: () => void }) {
  const { cards, producer } = artifact;
  const { title, detail } = linksSummary(artifact);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-expanded={isOpen}
      data-testid="artifact-links-bar"
      className="lg:hidden flex items-center gap-3 max-sm:touch-hit px-4 py-3 bg-surface shadow-sheet rounded-t-sheet text-left flex-shrink-0 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
    >
      {cards.total === 0 && producer && <StatusDot statusId={producer.statusId} category={producer.category} />}
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-text-primary truncate">{title}</span>
        <span className="block text-[11px] text-text-tertiary truncate">{detail}</span>
      </span>
      {cards.total > 0 && <ProgressBar counts={countByStatus(cards.tasks)} width="w-[72px]" />}
      <span className="material-symbols-outlined text-[20px] leading-none text-text-secondary flex-shrink-0" aria-hidden="true">expand_less</span>
    </button>
  );
}

/** What the bar at the bottom of a phone says of the links, before the sheet opens. */
export function linksSummary(artifact: ArtifactDetail): { title: string; detail: string } {
  const { cards, producer } = artifact;
  if (cards.total > 0) return { title: doneLabel(cards.done, cards.total), detail: `${cards.total} ${cards.total === 1 ? 'issue' : 'issues'} from this document` };
  if (producer) return { title: `Result of ${producer.key ?? producer.title}`, detail: producer.title };
  return { title: 'Not linked', detail: 'No issue uses this file yet' };
}
