/**
 * The page of an image, a text or an HTML document. On an image a note goes on a point, and on a document on
 * the words that are chosen. As on the page of a video, a button shows the notes and what they are taken
 * with; for whoever has to review it they are there from the start, with the answer.
 * On a computer all of that is beside the document; on a phone, a line and the answer under it, and the
 * rest in a sheet. While a note is written, its field takes their place.
 */

import { useRef, useState, type ReactNode, type RefObject } from 'react';
import { artifactContentUrl } from '@/api/client';
import { ArtifactDetails } from '@/components/artifacts/ArtifactDetails';
import { LinksBar, linksSummary } from '@/components/artifacts/ArtifactLinks';
import { ReplacedNotice } from '@/components/artifacts/ArtifactVersions';
import { DocStage } from '@/components/artifacts/DocStage';
import { ImageStage } from '@/components/artifacts/ImageStage';
import { NoteField } from '@/components/artifacts/NoteField';
import { NotesButton } from '@/components/artifacts/NotesButton';
import { NoteRow, ReviewNotes, type PlacedNotes } from '@/components/artifacts/ReviewNotes';
import type { Stage, StageMark } from '@/components/artifacts/stage';
import { useUnsentMark } from '@/components/artifacts/useReviewParts';
import { ReviewActions, useReviewAnswer } from '@/components/board/ReviewActions';
import { BAR_BUTTON, BAR_BUTTON_QUIET, BAR_BUTTON_ROUND, BAR_ICON } from '@/components/shared/barButton';
import { BottomSheet } from '@/components/shared/BottomSheet';
import { Button } from '@/components/shared/Button';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import type { LeftNote } from '@/hooks/useSentNotes';
import { useVideoReview } from '@/hooks/useVideoReview';
import { artifactDisplayName } from '@/utils/artifacts';
import { placeState, type Placed } from '@/utils/places';
import { bySecond, countNotes, notesDeleted, type VideoNote } from '@/utils/reviewNotes';
import type { ArtifactDetail } from '@/types';

interface DocRoomProps {
  spaceId: string;
  artifact: ArtifactDetail;
  /** The dialog this fills. */
  page: RefObject<HTMLElement | null>;
  /** There is room for a column beside the document. */
  beside: boolean;
  /** Whether it already had a newer version when it was opened. */
  wasOld: boolean;
  /** What the bar at the top has, as on the page of any artifact: on the left, and on the right. */
  back: ReactNode;
  actions: ReactNode;
  /** Its issues and its versions. */
  links: ReactNode;
  detailsOpen: boolean;
  onDetails: (open: boolean) => void;
  /** Another version, or another result of the same issue. */
  onOpenVersion: (id: string) => void;
  /** What it waited for was answered. */
  onAnswered: () => void;
}

/** One of the versions before, with its number in the list of its own. */
type Numbered = (LeftNote | VideoNote) & { n: number; isEarlier: boolean };

export function DocRoom({ spaceId, artifact, page, beside, wasOld, back, actions, links, detailsOpen, onDetails, onOpenVersion, onAnswered }: DocRoomProps) {
  const { id, name, view } = artifact;
  const isImage = view === 'image';
  const isTouch = useMediaQuery('(pointer: coarse)');
  const review = useVideoReview(artifact);
  const answerState = useReviewAnswer();
  const stage = useRef<Stage>(null);
  const main = useRef<HTMLDivElement>(null);
  const noteButton = useRef<HTMLButtonElement>(null);
  const notesTitle = useRef<HTMLHeadingElement>(null);
  /** The note whose place is shown. */
  const [selected, setSelected] = useState<string | null>(null);
  /** The words that are chosen, to name them. The stage says where a note goes. */
  const [picked, setPicked] = useState<Placed | null>(null);
  /** What a key opens is there at once. */
  const [byKey, setByKey] = useState(false);
  /** A document can have a note on the whole of it before it is there, or if it never is. */
  const [isReady, setIsReady] = useState(!isImage);
  const [found, setFound] = useState<Record<string, boolean>>({});

  const { wait, writing, shown: noting = false } = review ?? {};
  // On a phone, a note would take the place of the answer that is being written.
  const mayWrite = noting && review!.mayWrite && (beside || answerState.step === 'choose');

  // ── The notes, with their numbers and their places ──
  const here = review ? [...review.sent, ...review.notes.map((note) => (note.id === writing?.id ? { ...note, second: writing.second, place: writing.place, text: writing.text } : note))].sort(bySecond) : [];
  // With nothing written it is not sent: it has the number it would have, and the rest keep theirs.
  const blank = writing && !here.some((note) => note.id === writing.id) ? { ...writing, artifactId: id, name, version: artifact.version } : null;
  const numbered: Numbered[] = [
    ...(review?.earlier ?? []).flatMap(({ notes }) => notes.map((note, i) => ({ ...note, n: i + 1, isEarlier: true }))),
    ...here.map((note, i) => ({ ...note, n: i + 1, isEarlier: false })),
    ...(blank ? [{ ...blank, n: here.filter(({ second }) => second <= blank.second).length + 1, isEarlier: false }] : []),
  ];
  const numberOf = (noteId: string) => numbered.find((note) => note.id === noteId)?.n ?? 0;
  const stateOf = (noteId: string) => (noteId in found ? placeState(numbered.find((note) => note.id === noteId)?.place, found[noteId]) : null);
  const marks = noting ? numbered.flatMap(({ place, isEarlier, ...note }): StageMark[] => (place ? [{ id: note.id, n: note.n, text: note.text, place, isEarlier, isDrawn: !isEarlier || note.id === selected }] : [])) : [];

  // ── Taking one ──
  const start = (at: Placed, isKey = false) => {
    if (!review) return;
    setByKey(isKey);
    setSelected(null);
    const isWritten = Boolean(writing?.text.trim());
    // On an image, the press was to leave the one that is written.
    if (isImage && isWritten) review.finish();
    else if (writing && !isWritten) {
      review.move(at);
      // The press took the keyboard away from it.
      page.current?.querySelector<HTMLElement>('[data-testid="note-field"]')?.focus();
    } else review.start(at);
  };
  const noteHere = (isKey: boolean) => {
    const at = stage.current?.here();
    if (at) start(at, isKey);
  };
  const edit = (note: VideoNote, isKey: boolean) => {
    setByKey(isKey);
    setSelected(null);
    review?.edit(note);
    if (note.place) stage.current?.show(note.place);
    if (!beside) onDetails(false);
  };
  /** Once what had the keyboard is gone. With a finger there is no ring, nor for Enter of the keyboard of a phone. */
  const focusOn = (find: () => HTMLElement | null | undefined) => requestAnimationFrame(() => find()?.focus({ preventScroll: true, ...(isTouch && { focusVisible: false }) }));
  const leaves = (how: () => void) => () => {
    how();
    focusOn(() => noteButton.current);
  };

  // ── Looking at one ──
  const show = ({ id: noteId, place }: LeftNote | VideoNote) => {
    setSelected(noteId);
    if (place) stage.current?.show(place);
    if (beside) return;
    onDetails(false);
    focusOn(() => page.current?.querySelector<HTMLElement>('[data-testid="chosen-note"] button'));
  };
  const select = (noteId: string) => {
    review?.finish();
    setSelected(noteId === selected ? null : noteId);
    if (beside) requestAnimationFrame(() => page.current?.querySelector(`[data-note="${noteId}"]`)?.scrollIntoView({ block: 'nearest' }));
  };

  // ── Pieces ──
  const field = noting && review && writing?.place && (
    <NoteField
      key={writing.id}
      second={writing.second}
      placed={{ number: numberOf(writing.id), place: writing.place, onNudge: (way, withShift) => stage.current?.nudge(writing.place!, way, withShift) }}
      text={writing.text}
      savedOn={wait ? null : review.issue.key ?? 'the issue'}
      eases={!byKey}
      onWrite={review.write}
      onDone={leaves(review.finish)}
      onLeave={leaves(review.leave)}
    />
  );
  const unsentMark = useUnsentMark(review, Boolean(!beside && field && answerState.draft.trim()));

  const noteOn = mayWrite && (!writing || picked) && (
    <Button
      ref={noteButton}
      variant="tonal"
      // The same place with words chosen and without: it does not move under the finger.
      className="pointer-coarse:touch-hit min-w-0 max-w-full flex-shrink ml-auto"
      // The words stay chosen until it is pressed.
      onMouseDown={(e) => e.preventDefault()}
      disabled={!isReady}
      onClick={(e) => noteHere(e.detail === 0)}
      data-testid="add-note"
    >
      <span className="material-symbols-outlined text-[18px] leading-none -ml-1" aria-hidden="true">add_comment</span>
      <span className="truncate">Note{picked?.place.kind === 'words' && !beside && ` on “${picked.place.quote}”`}</span>
    </Button>
  );

  const placed: PlacedNotes = {
    numberOf,
    selected,
    stateOf,
    hint: isImage
      ? `${beside ? 'Click' : 'Tap'} where something has to change, and write it there.`
      : 'Select the words that have to change, and press Note. With nothing selected, it is about the whole document.',
    tool: beside && noteOn,
  };
  const details = (
    <ArtifactDetails
      spaceId={spaceId}
      artifact={artifact}
      review={review}
      links={links}
      notes={noting && <ReviewNotes title={notesTitle} review={review!} artifactId={id} placed={placed} field={beside && field} onShow={show} onEdit={edit} onOpenVideo={onOpenVersion} />}
      onAnswered={onAnswered}
    />
  );

  const answer = review && wait && (
    <ReviewActions
      state={answerState}
      wait={wait}
      spaceId={spaceId}
      taskId={review.issue.id}
      results={review.issue.results.length}
      sent={review.sentOnAll}
      wide={!beside}
      onChanged={() => {
        review.settle();
        setSelected(null);
        onAnswered();
        page.current?.focus();
      }}
    />
  );

  /** On a phone, over the answer: the note that is looked at, or what to do and the way to the rest. */
  const line = () => {
    if (picked && mayWrite) return noteOn;
    const chosen = numbered.find((note) => note.id === selected);
    const mine = chosen && review!.notes.find((note) => note.id === chosen.id && !review!.isSending(note));
    if (chosen) {
      return (
        <div data-testid="chosen-note" className="flex-1 min-w-0 my-1 flex items-start rounded-[12px] bg-surface-variant max-h-32 overflow-y-auto">
          <NoteRow
            note={chosen}
            number={chosen.n}
            isEarlier={chosen.isEarlier}
            isOn
            state={stateOf(chosen.id)}
            onShow={leaves(() => setSelected(null))}
            onEdit={mine && mayWrite ? (isKey) => edit(mine, isKey) : undefined}
            onRemove={mine && (() => { setSelected(null); review!.remove([mine]); })}
          />
        </div>
      );
    }
    if (review!.removed.length > 0) {
      return (
        <>
          <p className="flex-1 min-w-0 flex items-center gap-1 text-[13px] text-text-secondary">{notesDeleted(review!.removed.length)}<Button autoFocus={!detailsOpen} variant="ghost" size="sm" className="pointer-coarse:touch-hit" aria-label={`${notesDeleted(review!.removed.length)}. Undo`} onClick={leaves(review!.undo)}>Undo</Button></p>
          {noteOn}
        </>
      );
    }
    return (
      <>
        {mayWrite && here.length === 0 && <p className="flex-1 min-w-0 text-[13px] leading-[1.35] text-text-secondary">{isImage ? 'Tap' : 'Select'} what has to change</p>}
        <button type="button" onClick={() => onDetails(true)} aria-haspopup="dialog" aria-expanded={detailsOpen} data-testid="artifact-links-bar" className="mr-auto min-w-0 flex items-center gap-1 min-h-touch text-left text-[13px] font-bold rounded-lg focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary">
          <span className="min-w-0 truncate">{!noting ? linksSummary(artifact).title : here.length > 0 ? countNotes(here.length) : 'Details'}</span>
          <span className="material-symbols-outlined text-[18px] leading-none flex-shrink-0 text-text-secondary" aria-hidden="true">expand_less</span>
        </button>
        {noteOn}
      </>
    );
  };
  const foot = () => (field ? (
    <div className="flex flex-col items-end gap-2 px-4 py-3">{picked && noteOn}{field}</div>
  ) : (
    <>
      {answerState.step === 'choose' && <div className="flex items-center gap-3 px-4 min-h-13 py-1">{line()}</div>}
      {answer && <div className={`px-4 pb-3 ${answerState.step === 'choose' ? '' : 'pt-3'}`}>{answer}</div>}
    </>
  ));

  const stageProps = { ref: stage, marks, selected, writing: writing?.id ?? null, onMove: (at: Placed) => review?.move(at), onSelect: select };
  return (
    <div data-testid="doc-room" {...unsentMark} className="relative flex-1 min-h-0 flex flex-col overflow-clip bg-background text-text-primary">
      <p role="status" className="sr-only">{review?.news}</p>
      <header className="relative z-[4] flex items-center gap-2 md:gap-3 h-header px-2 md:px-5 border-b border-border-subtle bg-background flex-shrink-0">
        {back}
        <h1 id="artifact-page-title" className="min-w-0 flex-1 text-[14.5px] md:text-base font-extrabold tracking-[-0.015em] truncate">{artifactDisplayName(name)}</h1>
        {review && <NotesButton review={review} onPress={() => { setSelected(null); review.finish(); review.toggle(); }} short />}
        {view === 'html' && (
          // Until there is a frame, what is in its place: that it loads, or that it could not. It is a step of the
          // keyboard: on a phone it is there for one, and leaves its room to the title.
          <button type="button" onClick={() => (main.current?.querySelector('iframe') ?? main.current)?.focus()} aria-label="Read the document" title="Read the document" className={`${BAR_BUTTON} ${BAR_BUTTON_ROUND} ${BAR_BUTTON_QUIET} pointer-coarse:max-sm:not-focus-visible:sr-only`}>
            <span className={BAR_ICON} aria-hidden="true">visibility</span>
          </button>
        )}
        {actions}
      </header>

      <div className="flex-1 min-h-0 flex">
        <div className="flex-1 min-w-0 min-h-0 flex flex-col">
          {wasOld && <ReplacedNotice artifact={artifact} onOpen={onOpenVersion} />}
          <div ref={main} role="group" aria-label={isImage ? 'The image' : 'The document'} tabIndex={-1} className="relative flex-1 min-h-0 outline-none">
            {isImage
              ? <ImageStage {...stageProps} src={artifactContentUrl(spaceId, id)} name={name} onReady={setIsReady} onPoint={mayWrite ? start : null} />
              : <DocStage {...stageProps} spaceId={spaceId} artifact={artifact} onFound={setFound} onPick={setPicked} onNote={mayWrite ? () => noteHere(false) : null} />}
          </div>
          {!wasOld && <ReplacedNotice artifact={artifact} arrived onOpen={onOpenVersion} />}
          {!beside && (noting || answer
            ? <div data-testid="doc-foot" className="flex flex-col flex-shrink-0 bg-background border-t border-border-subtle">{foot()}</div>
            : <LinksBar artifact={artifact} isOpen={detailsOpen} onOpen={() => onDetails(true)} />)}
        </div>
        {beside && (
          <aside aria-label="Details" className="flex flex-col w-[380px] flex-shrink-0 border-l border-border-subtle bg-background">
            <div className="flex-1 min-h-0 overflow-y-auto px-4 py-5">{details}</div>
            {answer && <div className="px-4 py-3.5 border-t border-border-subtle flex-shrink-0">{answer}</div>}
          </aside>
        )}
      </div>

      {!beside && (
        <BottomSheet open={detailsOpen} onClose={() => onDetails(false)} label="Details" keeps>
          <div className="px-4 pt-2 pb-5">{details}</div>
        </BottomSheet>
      )}
    </div>
  );
}
