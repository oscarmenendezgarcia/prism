/**
 * The notes that people and agents left on a video, an audio, an image or a document, read from the comments
 * of its issue: what was asked for in a review, and what someone wrote with no review to answer. They follow
 * what others write.
 */

import { useState } from 'react';
import { getTaskForPanel } from '@/api/client';
import { usePolled } from '@/hooks/usePolled';
import { bySecond, readNotes, type SentNote } from '@/utils/reviewNotes';
import { workerName } from '@/utils/workers';
import type { ArtifactDetail, Comment } from '@/types';

/** A note with who left it. */
export interface LeftNote extends SentNote {
  id: string;
  by: string;
}

const notesIn = ({ id, text, author, worker }: Comment) => readNotes(text).map(({ notes, ...of }, i) => ({
  ...of,
  notes: notes.map((note, n): LeftNote => ({ ...note, id: `${id}-${i}-${n}`, by: worker ? workerName(worker) : author })),
}));

export function useSentNotes({ spaceId, producer, name, version, versions }: ArtifactDetail) {
  const taskId = producer?.id;
  const { data } = usePolled(taskId ? `${spaceId}/${taskId}` : null, (etag) => getTaskForPanel(spaceId, taskId!, etag));
  // In sight at once, and not when they are asked for again.
  const [added, setAdded] = useState<Comment[]>([]);
  const comments = data?.comments ?? [];
  const sent = [...comments, ...added.filter(({ id }) => !comments.some((comment) => comment.id === id))].flatMap(notesIn);
  const notesOf = (of: { name: string; version: number }) => sent
    .filter((one) => one.version === of.version && one.name === of.name)
    .flatMap(({ notes }) => notes)
    // Those on a place go as they were said, in one comment or in several, and before any that is not sent.
    .map((note, i, all) => (note.place ? { ...note, second: i - all.length } : note))
    .sort(bySecond);

  return {
    /** All of its issue, by what they are on. */
    all: sent,
    /** Of this version, by second. */
    here: notesOf({ name, version }),
    /** Of those before it, the last first. */
    earlier: versions
      .filter((one) => one.version < version)
      .sort((a, b) => b.version - a.version)
      .map((one) => ({ version: one.version, notes: notesOf(one) }))
      .filter(({ notes }) => notes.length > 0),
    /** One that was just sent. */
    add: (comment: Comment) => setAdded((before) => [...before, comment]),
  };
}
