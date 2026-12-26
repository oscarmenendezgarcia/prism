/**
 * Reviewing a video: the notes someone takes on it, each at its second. A note is kept from its first
 * letter, so whatever happens to the page, what was written is there. The review is of an issue, which
 * may have made several videos: its notes are of all of them, and go together.
 */

import { useState } from 'react';
import type { VideoPlayer } from '@/hooks/useVideo';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { dropNote, keepNote, useReviewNotes } from '@/stores/useReviewNotes';
import { bySecond, type VideoNote } from '@/utils/reviewNotes';
import { isYours, mayAnswer } from '@/utils/waits';
import type { ArtifactDetail, IssueWait } from '@/types';

export interface VideoReview {
  /** The issue that made it. */
  issue: NonNullable<ArtifactDetail['producer']>;
  /** What it waits for, when that is the review of whoever is looking. Null once it does not, with notes left. */
  wait: IssueWait | null;
  /** Of all its videos. */
  all: VideoNote[];
  /** Of this video, by second. */
  notes: VideoNote[];
  /** The one being written: its second, and its text once it has any. */
  writing: { id: string; second: number; text: string } | null;
  /** Stops the video to write a note where it is. */
  start: () => void;
  write: (text: string) => void;
  finish: () => void;
  edit: (note: VideoNote) => void;
  remove: (note: VideoNote) => void;
}

/** Over http a browser has no crypto.randomUUID. */
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;

/** @returns Null when there is nothing to review here, nor notes left from when there was. */
export function useVideoReview({ id: artifactId, name, version, producer: issue }: ArtifactDetail, { video, stop, seek }: VideoPlayer): VideoReview | null {
  const me = useAuthStore((s) => s.status?.user);
  const all = useReviewNotes(issue?.id);
  const [place, setPlace] = useState<{ id: string; second: number } | null>(null);

  const waitingFor = issue?.waitingFor;
  const wait = waitingFor?.kind === 'review' && isYours(waitingFor, me) && mayAnswer(waitingFor, me) ? waitingFor : null;
  if (!issue || (!wait && all.length === 0)) return null;

  return {
    issue,
    wait,
    all,
    notes: all.filter((note) => note.artifactId === artifactId).sort(bySecond),
    writing: place && { ...place, text: all.find(({ id }) => id === place.id)?.text ?? '' },
    start: () => {
      stop();
      setPlace({ id: newId(), second: video.current?.currentTime ?? 0 });
    },
    write: (text) => {
      if (!place) return;
      if (text.trim() === '') dropNote(issue.id, place.id);
      else keepNote(issue.id, { ...place, artifactId, name, version, text });
    },
    finish: () => setPlace(null),
    edit: (note) => {
      stop();
      seek(note.second);
      setPlace({ id: note.id, second: note.second });
    },
    remove: (note) => {
      dropNote(issue.id, note.id);
      if (place?.id === note.id) setPlace(null);
      useAppStore.getState().showToast('Note deleted', 'success', { label: 'Undo', onClick: () => keepNote(issue.id, note) });
    },
  };
}
