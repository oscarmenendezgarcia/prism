/** What there is to say of a video beside it: what its issue waits for, what it is, and `links`: its issues and its versions. */

import { useRef, type ReactNode } from 'react';
import { WaitPanel } from '@/components/board/WaitPanel';
import type { VideoPlayer } from '@/hooks/useVideo';
import type { ArtifactDetail } from '@/types';
import { publishedLine } from '@/utils/artifacts';
import { clock } from '@/utils/clock';

interface VideoDetailsProps {
  spaceId: string;
  artifact: ArtifactDetail;
  player: VideoPlayer;
  links: ReactNode;
  /** What it waited for was answered. */
  onAnswered: () => void;
}

export function VideoDetails({ spaceId, artifact, player: { duration, width, height }, links, onAnswered }: VideoDetailsProps) {
  const { producer } = artifact;
  const container = useRef<HTMLDivElement>(null);
  const facts = [duration !== null && clock(duration), width > 0 && `${width} × ${height}`, publishedLine(artifact)].filter(Boolean).join(' · ');

  return (
    <div ref={container} tabIndex={-1} className="flex flex-col gap-5 outline-none">
      {producer?.waitingFor && (
        <WaitPanel
          key={`${producer.id}-${producer.waitingFor.kind}`}
          wait={producer.waitingFor}
          spaceId={spaceId}
          taskId={producer.id}
          // What had the focus goes with it.
          onChanged={() => { onAnswered(); container.current?.focus(); }}
        />
      )}
      <p className="text-[13px] text-text-tertiary" data-testid="video-facts">{facts}</p>
      {links}
    </div>
  );
}
