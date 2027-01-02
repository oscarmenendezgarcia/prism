/**
 * A text or an HTML page to leave notes on. Some words are chosen as anywhere else, and a button beside them
 * takes the note; a press alone does nothing, so that it can be read, moved and used. What marks the words
 * is Prism's, over the document, which knows nothing of it.
 */

import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { getArtifactHtml, getArtifactText, TEXT_RENDER_LIMIT } from '@/api/client';
import { DownloadLink, LoadFailed, Loading } from '@/components/artifacts/ArtifactViewer';
import { NoteNumber } from '@/components/artifacts/PlaceMark';
import type { StageMark, StageProps } from '@/components/artifacts/stage';
import { Button } from '@/components/shared/Button';
import { MarkdownViewer } from '@/components/shared/MarkdownViewer';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { formatBytes } from '@/utils/artifacts';
import { onFramedReader } from '@/utils/framedReader';
import { isolatedDocument } from '@/utils/isolatedDocument';
import type { Placed } from '@/utils/places';
import { readDocument, type Box, type Found, type Mark, type Reader, type Seen, type Told } from '@/utils/readDocument';
import type { ArtifactDetail } from '@/types';

interface DocStageProps extends StageProps {
  spaceId: string;
  artifact: ArtifactDetail;
  /** For each note of the versions before, whether the document still says what it is about. */
  onFound: (found: Record<string, boolean>) => void;
  /** Some words are chosen; null when they no longer are. */
  onPick: (picked: Placed | null) => void;
  /** With a mouse, a note on them is taken right there. Null when none can be. */
  onNote: (() => void) | null;
}

interface Content { text: string; truncated: boolean }

const readHtml = async (...of: Parameters<typeof getArtifactHtml>): Promise<Content> => ({ text: await getArtifactHtml(...of), truncated: false });

/** Reads what a document holds; `retry` starts over after a failure. */
function useContent(spaceId: string, { id, view }: ArtifactDetail) {
  const [content, setContent] = useState<Content | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const read = view === 'html' ? readHtml : getArtifactText;

  useEffect(() => {
    const controller = new AbortController();
    setContent(null);
    setFailed(false);
    read(spaceId, id, controller.signal)
      .then(setContent)
      .catch((err: unknown) => { if ((err as Error).name !== 'AbortError') setFailed(true); });
    return () => controller.abort();
  }, [read, spaceId, id, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { content, failed, retry };
}

export function DocStage(props: DocStageProps) {
  const { content, failed, retry } = useContent(props.spaceId, props.artifact);
  if (failed) return <LoadFailed onRetry={retry} />;
  return content ? <Loaded {...props} content={content} /> : <Loading />;
}

// ── The turn of a note: those sent are under zero, then what is on no words, and then as they are read ──
const WHOLE: Placed = { second: 0, place: { kind: 'whole' } };
const placedAt = ({ place, turn }: Found): Placed => ({ second: 1 + turn, place });

const NOTHING: Seen = { corner: { x: 0, y: 0 }, boxes: {}, picked: null, isChoosing: false };
const at = ({ x, y, w = 0, h = 0 }: Partial<Box> & { x: number; y: number }) => ({ '--x': `${x}px`, '--y': `${y}px`, '--w': `${w}px`, '--h': `${h}px` }) as CSSProperties;

/** The size of a number, and how far the next one goes when two notes begin nearly at the same place. */
const NUMBER = 17;
/** More than anyone reads at once: the rest are in the list. */
const MOST_MARKS = 200;
const MOST_MOVES = 20;
function numbersFor(firsts: Box[]): Array<{ x: number; y: number }> {
  const numbers: Array<{ x: number; y: number }> = [];
  for (const { x, y, w } of firsts) {
    const number = { x: x + w + 6, y: y - 2 };
    const isTaken = () => numbers.some((other) => Math.abs(other.x - number.x) < NUMBER && Math.abs(other.y - number.y) < NUMBER);
    for (let moves = 0; moves < MOST_MOVES && isTaken(); moves += 1) number.x += 4;
    numbers.push(number);
  }
  return numbers;
}

function Loaded({ ref, spaceId, artifact, content: { text, truncated }, marks: all, selected, writing, onMove, onSelect, onFound, onPick, onNote }: DocStageProps & { content: Content }) {
  const [reader, setReader] = useState<Reader | null>(null);
  const [{ corner, boxes, picked, isChoosing }, setSeen] = useState(NOTHING);
  const hasMouse = useMediaQuery('(hover: hover) and (pointer: fine)');
  // The last are those of whoever is looking.
  const marks = all.slice(-MOST_MARKS);

  // What it tells arrives whenever it likes: it is for who listens now.
  // A page may say by itself that a note was pressed, or put what Prism draws on it under the pointer. Leaving
  // a note may save it: while one is half written, nothing on the page does.
  const isHeld = artifact.view === 'html' && marks.some(({ id, text: said }) => id === writing && said.trim() !== '');
  const select = (id: string) => { if (!isHeld && id !== writing) onSelect(id); };
  const now = useRef({ onMove, select });
  now.current = { onMove, select };
  const [told] = useState<Told>(() => ({ onSeen: setSeen, onPress: (id) => now.current.select(id), onStep: (found) => now.current.onMove(placedAt(found)) }));

  // As text: it is told only of what changes, and not each time that this is drawn.
  const asked = JSON.stringify(marks.flatMap(({ id, place, isDrawn }): Mark[] => (place.kind === 'words' ? [{ id, quote: place.quote, nth: place.nth, isDrawn }] : [])));
  useEffect(() => reader?.mark(JSON.parse(asked) as Mark[]), [reader, asked]);

  const about = marks.find(({ id }) => id === writing)?.place;
  useEffect(() => {
    reader?.keep(about?.kind === 'words' ? about : null);
    // The words of a note are chosen no more. After they are marked: they are always seen as one or the other.
    if (about) reader?.clear();
  }, [reader, about]);

  // Of a document that is cut short, what is not found may be further on.
  const found = JSON.stringify(Object.fromEntries(marks.flatMap(({ id, isEarlier }) => (isEarlier && id in boxes && (boxes[id] || !truncated) ? [[id, boxes[id] !== null]] : []))));
  useEffect(() => onFound(JSON.parse(found) as Record<string, boolean>), [found, onFound]);
  const chosen = JSON.stringify(picked && placedAt(picked));
  useEffect(() => onPick(JSON.parse(chosen) as Placed | null), [chosen, onPick]);

  useImperativeHandle(ref, () => ({
    here: () => (isChoosing ? null : picked ? placedAt(picked) : WHOLE),
    nudge: (place, way, withShift) => reader?.step(place.kind === 'words' ? place : null, way, withShift),
    show: (place) => { if (place.kind === 'words') reader?.show(place); },
  }));

  /** A new note is on the words that are still chosen, until the document says where it is. */
  const boxesOf = ({ id, place }: StageMark): Box[] => {
    const isPicked = picked && place.kind === 'words' && place.quote === picked.place.quote && place.nth === picked.place.nth;
    return boxes[id] ?? (isPicked && !(id in boxes) ? picked.boxes : []);
  };
  const isOn = (id: string) => id === selected || id === writing;
  const drawn = marks.filter(({ isDrawn }) => isDrawn).map((mark) => ({ ...mark, boxes: boxesOf(mark) })).filter((mark) => mark.boxes.length > 0);
  const numbers = numbersFor(drawn.map((mark) => mark.boxes[0]));
  const end = picked?.boxes.at(-1);

  const over = (
    <>
      {drawn.flatMap((mark) => mark.boxes.map(({ x, y, w, h }, i) => (
        <span
          key={`${mark.id}-${i}`}
          aria-hidden="true"
          data-testid="marked-words"
          style={at({ x: x - 2, y: y - 1, w: w + 4, h: h + 2 })}
          className={`absolute left-(--x) top-(--y) w-(--w) h-(--h) rounded-[5px] pointer-events-none forced-colors:outline transition-colors duration-base ${mark.isEarlier ? 'ring-1 ring-inset ring-primary' : isOn(mark.id) ? 'bg-primary/[0.22]' : 'bg-primary/[0.14]'}`}
        />
      )))}
      {/* Like the call of a footnote: for the eye and the finger, as the words are. The list has the same, with what was said. */}
      {drawn.map(({ id, n, text: said, isEarlier }, i) => (
        <button
          key={id}
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          title={said}
          onClick={() => select(id)}
          data-testid="place-mark"
          style={at(numbers[i])}
          className={`absolute left-(--x) top-(--y) -translate-1/2 rounded-full bg-background after:absolute after:-inset-[4.5px] press ${isOn(id) ? 'z-[2]' : 'z-[1]'}`}
        >
          <NoteNumber n={n} isEarlier={isEarlier} isSmall />
        </button>
      ))}
      {picked && end && onNote && hasMouse && !isHeld && (
        <span style={at({ x: Math.max(end.x + end.w, 88), y: picked.hasRoom ? end.y + end.h + 6 : end.y - 38 })} className="absolute z-[3] left-(--x) top-(--y) -translate-x-full">
          {/* The words stay chosen until it is pressed. */}
          <Button size="sm" className={`shadow-md animate-pop-in ${picked.hasRoom ? 'origin-top-right' : 'origin-bottom-right'}`} onMouseDown={(e) => e.preventDefault()} onClick={onNote} data-testid="note-on-words">
            <span className="material-symbols-outlined text-[16px] leading-none -ml-0.5" aria-hidden="true">add_comment</span>Note
          </Button>
        </span>
      )}
    </>
  );
  if (artifact.view === 'html') return <Page html={text} name={artifact.name} corner={corner} told={told} onReader={setReader}>{over}</Page>;
  return (
    <Text text={text} isMarkdown={artifact.view === 'markdown'} told={told} onReader={setReader} over={over}>
      {truncated && (
        <div className="mt-4 flex items-center gap-3 flex-wrap">
          <p className="text-xs text-text-secondary">The first {formatBytes(TEXT_RENDER_LIMIT)} of {formatBytes(artifact.size ?? text.length)}.</p>
          <DownloadLink spaceId={spaceId} artifact={artifact} label={`Download all of ${artifact.name}`} />
        </div>
      )}
    </Text>
  );
}

interface SheetProps {
  told: Told;
  onReader: (reader: Reader) => void;
  children: ReactNode;
}

function Text({ text, isMarkdown, told, onReader, over, children }: SheetProps & { text: string; isMarkdown: boolean; over: ReactNode }) {
  const scroller = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const reader = readDocument({ root: root.current!, scroller: scroller.current!, ...told });
    onReader(reader);
    return reader.stop;
  }, [told, onReader]);
  return (
    // Safari does not take the keys to what scrolls on its own.
    <div ref={scroller} tabIndex={0} data-testid="text-stage" className="h-full overflow-y-auto overflow-x-hidden px-5 md:px-14 py-6 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary">
      <div className="relative max-w-[72ch] mx-auto">
        <div ref={root}>
          {isMarkdown
            ? <MarkdownViewer content={text} variant="prose" allowImages={false} withLines />
            : <pre data-line={1} className="font-mono text-xs leading-relaxed text-text-primary whitespace-pre-wrap break-words">{text}</pre>}
        </div>
        {over}
        {children}
      </div>
    </div>
  );
}

/** Its scripts run, but without Prism's origin: no cookies, no API, no top window (isolatedDocument.ts). */
function Page({ html, name, corner, told, onReader, children }: SheetProps & { html: string; name: string; corner: Seen['corner'] }) {
  const frame = useRef<HTMLIFrameElement>(null);
  /** A page can take its own frame somewhere else, where there is nobody to ask: its reader goes, or it loads once more. */
  const [loads, setLoads] = useState(0);
  const [isGone, setIsGone] = useState(false);
  const [opening, setOpening] = useState(0);
  useLayoutEffect(() => onFramedReader(frame.current!, told, onReader, () => { setIsGone(true); told.onSeen(NOTHING); }), [opening, told, onReader]);
  const isolated = useMemo(() => isolatedDocument(html), [html]);

  const reopen = () => {
    told.onSeen(NOTHING);
    setLoads(0);
    setIsGone(false);
    setOpening(opening + 1);
  };
  return (
    <div className="relative h-full overflow-clip bg-surface">
      {loads === 0 && <div className="absolute inset-0"><Loading /></div>}
      <iframe
        key={opening}
        ref={frame}
        sandbox="allow-scripts"
        // Out of the tab order on purpose: the bar offers reading it as a deliberate step.
        tabIndex={-1}
        referrerPolicy="no-referrer"
        srcDoc={isolated}
        title={name}
        data-testid="artifact-frame"
        onLoad={() => setLoads((n) => n + 1)}
        className={`block w-full h-full border-0 bg-white transition-opacity duration-base ease-default ${loads > 0 ? 'opacity-100' : 'opacity-0'}`}
      />
      {isGone || loads > 1 ? (
        <div role="alert" className="absolute inset-0 z-[4] bg-background flex flex-col items-center justify-center gap-3 px-6 text-center">
          <p className="text-sm text-text-secondary">The document went to another page.</p>
          <Button variant="secondary" size="sm" className="pointer-coarse:touch-hit" onClick={reopen}>Open the document again</Button>
        </div>
      ) : <div style={at(corner)} className="absolute left-(--x) top-(--y) size-0">{children}</div>}
    </div>
  );
}
