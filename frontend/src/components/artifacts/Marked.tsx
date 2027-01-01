/** A text with the words that were looked for marked in it. */

import { splitAtWords } from '@/utils/findArtifacts';

export function Marked({ text, words }: { text: string; words: string[] }) {
  return splitAtWords(text, words).map((piece, i) => (
    i % 2 === 1 ? <mark key={i} className="bg-primary-container text-on-primary-container rounded-[3px]">{piece}</mark> : piece
  ));
}
