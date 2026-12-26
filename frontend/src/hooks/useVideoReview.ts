/**
 * Reviewing a video: the notes someone takes on it, each at its second. A note is kept from its first
 * letter, so whatever happens to the page, what was written is there. The review is of an issue, which
 * may have made several videos: its notes are of all of them, and go together.
 */

import { useState } from 'react';
import type { VideoPlayer } from '@/hooks/useVideo';
import { useAuthStore } from '@/stores/useAuthStore';
import { dropNote, keepNote, useReviewNotes } from '@/stores/useReviewNotes';
import { clock } from '@/utils/clock';
import { bySecond, type VideoNote } from '@/utils/reviewNotes';
import { isYours, mayAnswer } from '@/utils/waits';
import type { ArtifactDetail, IssueWait } from '@/types';

interface Writing {
  id: string;
  second: number;
  text: string;
  /** As it was, of one that is being changed. */
  before?: VideoNote;
}

export interface VideoReview {
  /** The issue that made it. */
  issue: NonNullable<ArtifactDetail['producer']>;
  /** What it waits for, when that is the review of whoever is looking. Null once it does not, with notes left. */
  wait: IssueWait | null;
  /** Of all its videos. */
  all: VideoNote[];
  /** Of this video, by second. */
  notes: VideoNote[];
  /** The one being written. */
  writing: Writing | null;
  /** Those just deleted, while there is a way back. */
  removed: VideoNote[];
  /** What a screen reader says of the last one written. */
  news: string;
  /** Stops the video to write a note where it is. */
  start: () => void;
  write: (text: string) => void;
  finish: () => void;
  edit: (note: VideoNote) => void;
  remove: (notes: VideoNote[]) => void;
  undo: () => void;
  /** Once it is answered: there is no way back to a note that was not in the answer. */
  settle: () => void;
}

/** Over http a browser has no crypto.randomUUID. */
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;

/** @returns Null when there is nothing to review here, nor notes left from when there was. */
export function useVideoReview({ id: artifactId, name, version, producer: issue }: ArtifactDetail, { video, stop, seek }: VideoPlayer): VideoReview | null {
  const me = useAuthStore((s) => s.status?.user);
  const all = useReviewNotes(issue?.id);
  const [writing, setWriting] = useState<Writing | null>(null);
  const [removed, setRemoved] = useState<VideoNote[]>([]);
  const [news, setNews] = useState('');

  const waitingFor = issue?.waitingFor;
  const wait = waitingFor?.kind === 'review' && isYours(waitingFor, me) && mayAnswer(waitingFor, me) ? waitingFor : null;
  if (!issue || (!wait && all.length === 0 && removed.length === 0)) return null;

  const open = (next: Writing) => {
    stop();
    setWriting(next);
    setRemoved([]);
    setNews('');
  };
  const remove = (notes: VideoNote[]) => {
    notes.forEach(({ id }) => dropNote(issue.id, id));
    setRemoved((before) => [...before, ...notes]);
    if (notes.some(({ id }) => id === writing?.id)) setWriting(null);
  };

  return {
    issue,
    wait,
    all,
    notes: all.filter((note) => note.artifactId === artifactId).sort(bySecond),
    writing,
    removed,
    news,
    start: () => open({ id: newId(), second: video.current?.currentTime ?? 0, text: '' }),
    write: (text) => {
      if (!writing) return;
      const { id, second, before } = writing;
      setWriting({ ...writing, text });
      if (text.trim() !== '') keepNote(issue.id, { id, second, artifactId, name, version, text });
      // Emptied, one that was there is deleted on leaving it, with a way back.
      else if (before) keepNote(issue.id, before);
      else dropNote(issue.id, id);
    },
    finish: () => {
      if (!writing) return;
      setWriting(null);
      if (writing.text.trim() !== '') setNews(`Note kept at ${clock(writing.second)}`);
      else if (writing.before) remove([writing.before]);
    },
    edit: (note) => {
      seek(note.second);
      open({ id: note.id, second: note.second, text: note.text, before: note });
    },
    remove,
    undo: () => {
      removed.forEach((note) => keepNote(issue.id, note));
      setRemoved([]);
    },
    settle: () => setRemoved([]),
  };
}
