/** What the page of an image or a document asks of what shows it, whatever it is. */

import type { Ref } from 'react';
import type { Place } from '@/utils/places';
import type { Arrow } from '@/utils/readDocument';

export interface StageMark {
  id: string;
  /** Its number in the list. */
  n: number;
  place: Place;
  text: string;
  /** Of a version before this one. */
  isEarlier: boolean;
  /** One of a version before is only looked for, until it is asked for: what it was about may have moved. */
  isDrawn: boolean;
}

/** A place, and its turn among the notes of a document, which go as they are read. Those of an image go as they are written. */
export interface Placed { place: Place; second?: number }

export interface Stage {
  /**
   * Where a note goes now: on the words that are chosen, and with none on the whole document, or in the
   * middle of an image. Null while there is no saying: they are being chosen, or the image is not there.
   */
  here: () => Placed | null;
  /** It says where with `onMove`. */
  nudge: (place: Place, way: Arrow, withShift: boolean) => void;
  show: (place: Place) => void;
}

export interface StageProps {
  ref: Ref<Stage>;
  marks: StageMark[];
  /** The note whose place is shown, and the one being written. */
  selected: string | null;
  writing: string | null;
  onMove: (at: Placed) => void;
  onSelect: (id: string) => void;
}
