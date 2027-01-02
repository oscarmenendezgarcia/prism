/**
 * Going over a video, an audio, an image or a document: the notes someone takes on it, each at its second or
 * on its place, and those others left. A note is kept on this device from its first letter, so whatever
 * happens to the page, what was written is there. In a review it waits for the answer, which takes all of
 * them: the review is of an issue, which may have made several things. With no review to answer it is saved
 * once it is written, as a comment on the issue.
 */

import { useState } from 'react';
import { useSentNotes, type LeftNote } from '@/hooks/useSentNotes';
import type { VideoPlayer } from '@/hooks/useVideo';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore, useCanEdit } from '@/stores/useAuthStore';
import { dropNote, keepNote, saveNotes, useReviewNotes, useSendingNotes } from '@/stores/useReviewNotes';
import { clock } from '@/utils/clock';
import { placeName, type Placed } from '@/utils/places';
import { asSent, bySecond, type SentNotes, type VideoNote } from '@/utils/reviewNotes';
import { isYours, mayAnswer } from '@/utils/waits';
import type { ArtifactDetail, IssueWait } from '@/types';

interface Writing extends Pick<VideoNote, 'id' | 'second' | 'place' | 'text'> {
  /** As it was, of one that is being changed. */
  before?: VideoNote;
}

export interface VideoReview {
  /** The issue that made it. */
  issue: NonNullable<ArtifactDetail['producer']>;
  /** What it waits for, when that is the review of whoever is looking. */
  wait: IssueWait | null;
  /** Whoever is looking may comment on the issue. */
  mayWrite: boolean;
  /** Whether the notes, and what they are taken with, are in sight. In a review they are from the start. */
  shown: boolean;
  toggle: () => void;
  /** Those nobody has yet, on all that the issue made. */
  all: VideoNote[];
  /** The same, on this one, by second. */
  notes: VideoNote[];
  /** Those of them on their way. */
  isSending: (note: VideoNote) => boolean;
  /** With no review to take them, those that were left behind: half written, or that could not be saved. */
  stuck: VideoNote[];
  /** What everyone has: of this version, by second, and of those before it. */
  sent: LeftNote[];
  earlier: { version: number; notes: LeftNote[] }[];
  /** The same, on all that the issue made: the numbers of the next go on from there. */
  sentOnAll: SentNotes[];
  /** The one being written. */
  writing: Writing | null;
  /** Those just deleted, while there is a way back. */
  removed: VideoNote[];
  /** What a screen reader says of the last one written. */
  news: string;
  /** Stops the video to write a note where it is, or writes one on a place. */
  start: (at?: Placed) => void;
  /** The one being written is about somewhere else. */
  move: (at: Placed) => void;
  write: (text: string) => void;
  finish: () => void;
  /** Stops writing without saving it for others: it stays on this device. */
  leave: () => void;
  edit: (note: VideoNote) => void;
  /** Saves them as comments, one for each. */
  save: (notes: VideoNote[]) => Promise<void>;
  remove: (notes: VideoNote[]) => void;
  undo: () => void;
  /** Once it is answered: there is no way back to a note that was not in the answer. */
  settle: () => void;
}

const whereOf = ({ second, place }: Pick<VideoNote, 'second' | 'place'>) => (place ? placeName(place) : clock(second));

/** Between those sent, which are under zero, and the rest; and a step so small that any number of them fit. */
const ON_ITS_WAY = -0.5;
const NEXT_ON_ITS_WAY = 1e-6;

/** Over http a browser has no crypto.randomUUID. */
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;

/**
 * @param player - Of a video or an audio.
 * @returns Null when no issue made it, or whoever is looking may not write on it and left nothing.
 */
export function useVideoReview(artifact: ArtifactDetail, player?: VideoPlayer): VideoReview | null {
  const { id: artifactId, spaceId, name, version, producer: issue } = artifact;
  const me = useAuthStore((s) => s.status?.user);
  const mayWrite = useCanEdit();
  const all = useReviewNotes(issue?.id);
  const sent = useSentNotes(artifact);
  /** Null while nobody said: then a review shows them. */
  const [asked, setAsked] = useState<boolean | null>(null);
  const [writing, setWriting] = useState<Writing | null>(null);
  const sending = useSendingNotes();
  const [removed, setRemoved] = useState<VideoNote[]>([]);
  const [news, setNews] = useState('');

  if (!issue || (!mayWrite && all.length === 0 && removed.length === 0)) return null;

  const waitingFor = issue.waitingFor;
  const wait = waitingFor?.kind === 'review' && isYours(waitingFor, me) && mayAnswer(waitingFor, me) ? waitingFor : null;
  const shown = asked ?? wait !== null;
  const isSending = ({ id }: VideoNote) => sending.includes(id);

  const remove = (notes: VideoNote[]) => {
    notes.forEach(({ id }) => dropNote(issue.id, id));
    setRemoved((before) => [...before, ...notes]);
    setNews('');
    if (notes.some(({ id }) => id === writing?.id)) setWriting(null);
  };

  const save = async (notes: VideoNote[]) => {
    try {
      await saveNotes(spaceId, issue.id, notes, [...sent.all, ...all.filter(isSending).map(asSent)], (note, comment) => {
        sent.add(comment);
        setNews(`Note saved at ${whereOf(note)}`);
      });
    } catch (error) {
      setNews('');
      useAppStore.getState().showToast(`The note was not saved: ${error instanceof Error ? error.message : 'try again'}`, 'error');
    }
  };

  const keep = ({ id, second, place, text }: Writing) => keepNote(issue.id, { id, second, place, text, artifactId, name, version });
  const leave = () => {
    if (!writing) return;
    setWriting(null);
    if (writing.text.trim() !== '') setNews(`Note kept at ${whereOf(writing)}`);
    else if (writing.before) remove([writing.before]);
  };
  const finish = () => {
    leave();
    const note = all.find(({ id }) => id === writing?.id);
    if (note && writing?.text.trim() && !wait) void save([note]);
  };

  const open = (next: Writing) => {
    // One that was emptied goes as it does on leaving it: with a way back.
    const emptied = writing?.before && writing.text.trim() === '' ? [writing.before] : [];
    // In a review the one before waits with the rest.
    if (!wait) finish();
    player?.stop();
    // Whatever happens to the review meanwhile, what is being written stays in sight.
    setAsked(true);
    setWriting(next);
    setRemoved(emptied);
    setNews('');
  };

  return {
    issue,
    wait,
    mayWrite,
    shown,
    // Back as it would be by itself, it is again as if nobody had said: a review that arrives shows them.
    toggle: () => setAsked(shown === (wait !== null) ? !shown : null),
    all,
    notes: all
      .filter((note) => note.artifactId === artifactId)
      // On a place, one on its way is already after those sent, where it will be.
      .map((note) => (note.place && isSending(note) ? { ...note, second: ON_ITS_WAY + sending.indexOf(note.id) * NEXT_ON_ITS_WAY } : note))
      .sort(bySecond),
    isSending,
    stuck: wait ? [] : all.filter((note) => note.id !== writing?.id && !isSending(note)).sort(bySecond),
    sent: sent.here,
    earlier: sent.earlier,
    sentOnAll: sent.all,
    writing,
    removed,
    news,
    // On an image they go as they are written.
    start: (at) => open({ id: newId(), text: '', second: player ? player.video.current?.currentTime ?? 0 : Date.now(), ...at }),
    move: (at) => {
      if (!writing) return;
      const moved = { ...writing, ...at };
      setWriting(moved);
      setNews(`Note at ${placeName(at.place)}`);
      if (moved.text.trim() !== '') keep(moved);
    },
    write: (text) => {
      if (!writing) return;
      setWriting({ ...writing, text });
      if (text.trim() !== '') keep({ ...writing, text });
      // Emptied, no answer takes it, though it is still open. Leaving it has a way back to one that was there.
      else dropNote(issue.id, writing.id);
    },
    finish,
    leave,
    edit: (note) => {
      player?.seek(note.second);
      open({ id: note.id, second: note.second, place: note.place, text: note.text, before: note });
    },
    save,
    remove,
    undo: () => {
      removed.forEach((note) => keepNote(issue.id, note));
      setRemoved([]);
    },
    settle: () => {
      setWriting(null);
      setRemoved([]);
      setAsked(null);
    },
  };
}
