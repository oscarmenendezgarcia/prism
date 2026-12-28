/**
 * What the browser's Back and Forward do in Prism. Each thing that opens over the board is a step of
 * the history, so that Back closes it, and so is each change of space or of view.
 *
 * A step holds the whole screen it stands for, and what was under it. After each change the history is
 * put in line with the screen, whoever made it: what opens adds a step, and what closes with its X goes
 * back over its own, so that no step is left behind that does nothing. On Back or Forward it is the
 * other way round, and the screen is put in line with the step.
 *
 * Two kinds of things open. An issue and the page of an artifact are `layer`, which Forward and a
 * reload open again. The rest (dialogs, menus, sheets, the full screen of a video) are overlays, known
 * by a number: they can only be closed.
 */

export interface Layer {
  kind: 'issue' | 'artifact';
  id: string;
  /** What closing it goes back to, over the board. */
  under: Layer | null;
}

export interface Screen<L extends Layer = Layer> {
  /** The space and the view: another one is another step. The rest of the address is not. */
  place: string;
  layer: L | null;
}

export interface Overlay {
  id: number;
  close: () => void;
  /** Where to look for something written and not sent. */
  root: () => ParentNode | null;
}

interface Entry { screen: Screen; overlays: number[] }

/** A step: its number, and the screens from the last with nothing open to its own. */
interface Step { at: number; chain: Entry[] }

export interface BackApp {
  read: () => Screen;
  /** Puts it on screen. False when it cannot be: its space is gone. */
  show: (screen: Screen) => boolean;
  address: (screen: Screen) => string;
  /** Saves what is saved on leaving a field. */
  save: () => void;
  hasUnsent: (root: ParentNode | null) => boolean;
  askDiscard: (discard: () => void) => void;
}

/** How long to wait to be told of a step back, which takes about 10 ms, before giving it up. */
const STEP_MS = 2000;
/** And before taking it that it was one of a document. */
const DOCUMENT_STEP_MS = 300;
/** The most links to its own sections that are undone in a document that closes. */
const DOCUMENT_STEPS_MAX = 50;

const overlays: Overlay[] = [];
// Not from 1: the steps of before a reload have theirs.
let lastOverlay = Date.now();

let app: BackApp | null = null;
let step: Step = { at: 0, chain: [] };
let held = false;
let replaces = false;
let syncTimer: ReturnType<typeof setTimeout> | undefined;
let travel: { goal: number; then: () => void; tries: number; timer?: ReturnType<typeof setTimeout> } | null = null;

const readStep = (state: unknown): Step | null => (state as { prism?: Step } | null)?.prism ?? null;
const entryNow = (): Entry => ({ screen: app!.read(), overlays: overlays.map((o) => o.id) });
const isOpen = (id: number) => overlays.some((o) => o.id === id);

function sameLayer(a: Layer | null, b: Layer | null): boolean {
  if (!a || !b) return a === b;
  return a.kind === b.kind && a.id === b.id && sameLayer(a.under, b.under);
}

const sameScreen = (a: Screen, b: Screen) => a.place === b.place && sameLayer(a.layer, b.layer);
const sameEntry = (a: Entry, b: Entry) => sameScreen(a.screen, b.screen) && String(a.overlays) === String(b.overlays);

/** Whether one is what the other leaves when something of it closes. */
function isUnder(entry: Entry, over: Entry): boolean {
  if (entry.screen.place !== over.screen.place || !entry.overlays.every((id) => over.overlays.includes(id))) return false;
  if (sameLayer(entry.screen.layer, over.screen.layer)) return entry.overlays.length < over.overlays.length;
  for (let layer = over.screen.layer; layer; layer = layer.under) {
    if (sameLayer(layer.under, entry.screen.layer)) return true;
  }
  return false;
}

function lastIndexWhere<T>(list: T[], is: (item: T) => boolean): number {
  for (let i = list.length - 1; i >= 0; i--) if (is(list[i])) return i;
  return -1;
}

function write(how: 'pushState' | 'replaceState', next: Step): void {
  const address = app!.address(next.chain[next.chain.length - 1].screen);
  try {
    window.history[how]({ prism: next }, '', address);
  } catch {
    return; // Safari allows 100 in half a minute. The next change puts it in line.
  }
  step = next;
}

/** Goes to another step without anyone asking for it: the screen is already there. */
function goBy(delta: number, then: () => void): void {
  if (delta === 0) { then(); return; }
  travel = { goal: step.at + delta, then, tries: DOCUMENT_STEPS_MAX };
  hop(delta);
}

function hop(delta: number): void {
  // The links to its own sections followed in a document are steps too, and the page is not told when
  // one is undone. Only there is it tried again: one step too many would leave Prism.
  const hasDocument = step.chain.some((e) => e.screen.layer?.kind === 'artifact');
  window.history.go(delta);
  travel!.timer = setTimeout(() => {
    if (hasDocument && travel!.tries-- > 0) hop(travel!.goal - step.at);
    else travel = null;
  }, hasDocument ? DOCUMENT_STEP_MS : STEP_MS);
}

function arrive(at: Step): void {
  const { then } = travel!;
  travel = null;
  step = at;
  then();
}

/** Puts the history in line with the screen. */
function sync(): void {
  if (!app || held || travel) return;
  let next = entryNow();
  const { at, chain } = step;
  const last = chain.length - 1;
  const replacing = replaces;
  replaces = false;
  if (sameEntry(chain[last], next)) {
    // The filters, or a title someone changed. And WebKit goes back out of a page whose frame is gone
    // without changing its state.
    const now = { at, chain: [...chain.slice(0, last), next] };
    const isWritten = readStep(window.history.state)?.at === at && JSON.stringify(now) === JSON.stringify(step)
      && app.address(next.screen) === window.location.pathname + window.location.search;
    if (!isWritten) write('replaceState', now);
    return;
  }
  const closed = isUnder(next, chain[last]);
  const before = closed ? lastIndexWhere(chain, (e) => sameEntry(e, next)) : -1;
  if (before >= 0) { goBy(before - last, schedule); return; }
  // Over the last step that is still whole, in the place of what closed: a dialog that opens as an issue or an
  // artifact closes is over what was under that.
  const over = lastIndexWhere(chain, (e) => e.overlays.every(isOpen) && (next.screen.layer !== null || e.screen.layer === null));
  const position = closed || replacing ? Math.min(over + 1, last) : over + 1;
  if (position < last) {
    goBy(position - last, () => { replaces = true; sync(); });
    return;
  }
  const { place, layer } = next.screen;
  if (position > 0 && layer && chain[position - 1].screen.place !== place) {
    // An issue of another space, from the bell or a search: its board is under it.
    next = { screen: { ...next.screen, layer: null }, overlays: [] };
    schedule();
  }
  const isBare = !next.screen.layer && next.overlays.length === 0;
  write(position > last ? 'pushState' : 'replaceState', {
    at: at + position - last,
    chain: isBare ? [next] : [...chain.slice(0, position), next],
  });
}

/** Once what was pressed has done all it does: a menu that closes as a dialog opens is one change. */
function schedule(): void {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(sync, 0);
}

/** Puts the screen in line with the step someone went to. `was`: where they were. */
function land(was: Step, mayDiscard = false): void {
  const { at, chain } = step;
  const to = chain[chain.length - 1];
  const leaves = !sameScreen(to.screen, app!.read());
  const closing = overlays.filter((o) => !to.overlays.includes(o.id)).reverse();
  if (!mayDiscard && (leaves ? app!.hasUnsent(document) : closing.some((o) => app!.hasUnsent(o.root())))) {
    // Where they were, until they say.
    goBy(was.at - at, () => {
      schedule();
      app!.askDiscard(() => {
        if (at < was.at) goBy(at - step.at, () => land(was, true));
        else app!.show(to.screen);
      });
    });
    return;
  }
  if (leaves) app!.save();
  closing.forEach((o) => o.close());
  if (leaves && !app!.show(to.screen)) {
    // Its space was deleted: the step before it, or else the screen stays as it is.
    if (at < was.at && at > 0) { goBy(-1, () => land(was, mayDiscard)); return; }
    if (at > was.at) { goBy(was.at - at, schedule); return; }
    replaces = true;
  }
  // Forward to a dialog, which cannot be opened again, ends here in what was under it.
  schedule();
}

function onPopState(e: PopStateEvent): void {
  // Not `history.state`: with a frame just removed, WebKit still gives the one before.
  const arrived = readStep(e.state);
  if (travel) {
    clearTimeout(travel.timer);
    if (arrived) step = arrived;
    if (arrived && arrived.at !== travel.goal && travel.tries-- > 0) hop(travel.goal - arrived.at);
    else arrive(step);
    return;
  }
  // Someone wrote a # in the address: a step of the same screen.
  if (!arrived) { write('replaceState', { ...step, at: step.at + 1 }); return; }
  const was = step;
  step = arrived;
  land(was);
}

/**
 * Starts following the screen, and holds until `ready`: what the first load changes is not a step.
 * @returns The screen of this step when the page was reloaded in it, to be put back.
 */
export function startBackHistory(prism: BackApp): Screen | null {
  app = prism;
  held = true;
  replaces = false;
  window.addEventListener('popstate', onPopState);
  const kept = readStep(window.history.state);
  if (!kept) {
    step = { at: 0, chain: [entryNow()] };
    return null;
  }
  step = kept;
  return kept.chain[kept.chain.length - 1].screen;
}

/**
 * The first load is over: what is on screen takes the place of the step it started in. Reloaded with a
 * dialog open, which is gone, it goes back over it.
 */
export function backHistoryReady(): void {
  held = false;
  replaces = true;
  sync();
}

export function stopBackHistory(): void {
  window.removeEventListener('popstate', onPopState);
  clearTimeout(syncTimer);
  clearTimeout(travel?.timer);
  travel = null;
  app = null;
}

/** Something on screen may have changed. */
export const screenChanged = schedule;

/** Something opened over the rest, which Back closes. @returns What to call when it closes. */
export function overlayOpened(close: Overlay['close'], root: Overlay['root']): () => void {
  const overlay: Overlay = { id: ++lastOverlay, close, root };
  overlays.push(overlay);
  schedule();
  return () => {
    overlays.splice(overlays.indexOf(overlay), 1);
    schedule();
  };
}
