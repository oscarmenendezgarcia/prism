/** What there is to say of an artifact beside it: what its issue waits for, its notes, what it is, and `links`: its issues and its versions. */

import { useRef, type ReactNode } from 'react';
import { WaitPanel } from '@/components/board/WaitPanel';
import type { VideoPlayer } from '@/hooks/useVideo';
import type { VideoReview } from '@/hooks/useVideoReview';
import type { ArtifactDetail } from '@/types';
import { publishedLine } from '@/utils/artifacts';

interface ArtifactDetailsProps {
  spaceId: string;
  artifact: ArtifactDetail;
  /** Of a video or an audio: how long it is, and its size. */
  player?: VideoPlayer;
  /** Null when there is nowhere to leave a note. Its review is answered beside this. */
  review: VideoReview | null;
  links: ReactNode;
  notes?: ReactNode;
  /** What it waited for was answered. */
  onAnswered: () => void;
}

export function ArtifactDetails({ spaceId, artifact, player, review, links, notes, onAnswered }: ArtifactDetailsProps) {
  const { duration = null, width = 0, height = 0 } = player ?? {};
  const { producer } = artifact;
  const container = useRef<HTMLDivElement>(null);
  // How long it is, in its place before the server knows it.
  const wave = artifact.wave ?? (duration === null ? null : { seconds: duration, levels: '' });
  const facts = [width > 0 && `${width} × ${height}`, publishedLine({ ...artifact, wave })].filter(Boolean).join(' · ');

  return (
    <div ref={container} tabIndex={-1} className="flex flex-col gap-5 outline-none">
      {producer?.waitingFor && (
        <WaitPanel
          key={`${producer.id}-${producer.waitingFor.kind}`}
          wait={producer.waitingFor}
          spaceId={spaceId}
          taskId={producer.id}
          answeredBeside={Boolean(review?.wait)}
          sentNotes={review?.sentOnAll}
          // What had the focus goes with it.
          onChanged={() => { onAnswered(); container.current?.focus(); }}
        />
      )}
      {notes}
      <p className="text-[13px] text-text-tertiary" data-testid="video-facts">{facts}</p>
      {links}
    </div>
  );
}
