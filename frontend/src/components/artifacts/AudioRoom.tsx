/**
 * The page of a sound: its wave, large, which is also the way to move along it. There is nothing to
 * watch, so the lights stay on. Notes are taken on it as on a video, each at its second, and in a review
 * one answer takes them. With room, what there is to say of it is beside the wave; on a phone held up,
 * under it.
 */

import { useRef, useState, type ReactNode, type RefObject, type SyntheticEvent } from 'react';
import { artifactContentUrl } from '@/api/client';
import { LoadFailed } from '@/components/artifacts/ArtifactViewer';
import { NextResult } from '@/components/artifacts/NextResult';
import { NotesButton } from '@/components/artifacts/NotesButton';
import { useReviewParts } from '@/components/artifacts/useReviewParts';
import { NEWS_LOOK, NEWS_PLACE, VersionNews } from '@/components/artifacts/VersionNews';
import { Control, PlayButton, Sound } from '@/components/artifacts/VideoControls';
import { VideoDetails } from '@/components/artifacts/VideoDetails';
import { Unplayable, problemOf, type VideoProblem } from '@/components/artifacts/VideoStage';
import { WaveStrip } from '@/components/artifacts/Wave';
import { SteadyDigits, SteadyTime } from '@/components/shared/SteadyDigits';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useVideo, type VideoPlayer } from '@/hooks/useVideo';
import { useVideoKeys } from '@/hooks/useVideoKeys';
import { useVideoReview } from '@/hooks/useVideoReview';
import { useWave } from '@/hooks/useWave';
import { artifactDisplayName } from '@/utils/artifacts';
import { clock } from '@/utils/clock';
import type { ArtifactDetail } from '@/types';

interface AudioRoomProps {
  spaceId: string;
  artifact: ArtifactDetail;
  /** The dialog this fills. */
  page: RefObject<HTMLElement | null>;
  /** Whether it already had a newer version when it was opened. */
  wasOld: boolean;
  /** What the bar at the top has, as on the page of any artifact: on the left, and on the right. */
  back: ReactNode;
  actions: ReactNode;
  /** Its issues and its versions. */
  links: ReactNode;
  /** Another version, or another result of the same issue. */
  onOpenVersion: (id: string) => void;
  /** What it waited for was answered. */
  onAnswered: () => void;
}

/** From here, a finger on the wave of a phone moves it by more than a second. */
const LONG_S = 5 * 60;
const JUMP_S = 10;

function Controls({ player, note }: { player: VideoPlayer; note: ReactNode }) {
  const { video, second, duration, seek } = player;
  const isLong = duration !== null && duration > LONG_S;
  const jump = (by: number) => seek((video.current?.currentTime ?? 0) + by);
  // On a phone, a long one has its jumps where a short one has the rest: its own buttons are for the volume.
  const roomy = isLong ? 'max-sm:hidden' : '';
  return (
    <div className="flex items-center gap-2 sm:gap-3 w-full">
      <PlayButton player={player} size="size-13" icon="text-[28px]" />
      <span className="ml-1 sm:ml-0 text-[22px] font-bold tracking-[-0.02em] whitespace-nowrap">
        <SteadyTime second={second} duration={duration} large />
        {duration !== null && <span className={`text-[13px] font-semibold tracking-normal text-text-tertiary ${roomy}`}> / <SteadyDigits>{clock(duration)}</SteadyDigits></span>}
      </span>
      {isLong && (
        <span className="flex gap-2">
          <Control icon="replay_10" label="Back 10 seconds" onClick={() => jump(-JUMP_S)} />
          <Control icon="forward_10" label="Forward 10 seconds" onClick={() => jump(JUMP_S)} />
        </span>
      )}
      <span className="flex-1" />
      <span className={`contents ${roomy}`}><Sound player={player} /></span>
      {note}
    </div>
  );
}

/** While a note is written, what the keyboard of a phone leaves is for the wave and the field. */
const WAVE_WITH_KEYBOARD = '[@container_room_(max-height:30rem)]:flex-1 [@container_room_(max-height:30rem)]:min-h-0 [@container_room_(max-height:30rem)]:pb-3';
const GONE_WITH_KEYBOARD = '[@container_room_(max-height:30rem)]:hidden';

export function AudioRoom({ spaceId, artifact, page, wasOld, back, actions, links, onOpenVersion, onAnswered }: AudioRoomProps) {
  const { id, name } = artifact;
  const player = useVideo();
  const { video, events, stop } = player;
  const [problem, setProblem] = useState<VideoProblem | null>(null);
  /** Asked for again after it was cut, it goes on where it was. */
  const from = useRef(0);
  const beside = useMediaQuery('(min-width: 700px)');
  // A phone that lies: a note takes the place of the answer, as when it is held up.
  const isLow = useMediaQuery('(max-height: 500px)');
  const levels = useWave(spaceId, artifact, problem ? 'never' : 'now');

  const review = useVideoReview(artifact, player);
  const { notes, field, answer, tools, unsentMark } = useReviewParts({
    spaceId, artifact, player, review, place: beside && !isLow ? 'beside' : 'under', plays: !problem, idle: false, page, onDetails: () => {}, onOpenVideo: onOpenVersion, onAnswered,
    strip: (written, onNote) => <WaveStrip levels={levels} player={player} notes={written} onNote={onNote} />,
  });
  useVideoKeys(page, player, () => {});

  const onError = async (e: SyntheticEvent<HTMLAudioElement>) => {
    from.current = e.currentTarget.currentTime;
    const { error } = e.currentTarget;
    stop();
    setProblem(await problemOf(spaceId, id, error));
  };

  const details = <VideoDetails spaceId={spaceId} artifact={artifact} player={player} links={links} notes={notes} answeredBeside={Boolean(review?.wait)} onAnswered={onAnswered} />;
  const strip = tools?.strip ?? <WaveStrip levels={levels} player={player} />;
  // A note is written in place of the answer, when it is not among the others.
  const foot = field || answer;
  const withKeyboard = (classes: string) => (field ? classes : '');

  const sound = problem ? (
    <div className="flex-1 min-h-0 min-w-0">
      {problem === 'failed' ? <LoadFailed onRetry={() => setProblem(null)} /> : <Unplayable what="audio" spaceId={spaceId} artifact={artifact} />}
    </div>
  ) : beside ? (
    <div className="flex-1 min-h-0 flex flex-col justify-center gap-7 [@container_room_(max-height:26rem)]:gap-3 px-6 lg:px-12 pb-[6%]">
      <div className="h-[min(62%,380px)] min-h-[120px]">{strip}</div>
      <Controls player={player} note={tools?.note} />
    </div>
  ) : (
    <>
      <div className={`px-4 flex-shrink-0 h-[clamp(170px,37%,290px)] ${withKeyboard(WAVE_WITH_KEYBOARD)}`}>{strip}</div>
      <div className={`px-4 pt-3 pb-1 flex-shrink-0 ${withKeyboard(GONE_WITH_KEYBOARD)}`}><Controls player={player} note={tools?.note} /></div>
    </>
  );

  return (
    <div data-testid="audio-room" {...unsentMark} className="relative flex-1 min-h-0 flex flex-col overflow-clip @container-size/room bg-background text-text-primary">
      <p role="status" className="sr-only">{review?.news}</p>
      {/* The same element however the phone is held. */}
      {!problem && (
        <audio
          ref={video as RefObject<HTMLAudioElement | null>}
          src={artifactContentUrl(spaceId, id)}
          preload="metadata"
          data-testid="artifact-audio"
          {...events}
          onLoadedMetadata={(e) => {
            if (from.current) e.currentTarget.currentTime = from.current;
            events.onLoadedMetadata();
          }}
          onError={(e) => { void onError(e); }}
        />
      )}

      {/* Over the zone of a note, which on a phone reaches under it. */}
      <header className="relative z-[1] flex items-center gap-2 md:gap-3 h-header px-2 md:px-5 flex-shrink-0 [@container_room_(max-height:18rem)]:hidden">
        {back}
        <h1 id="artifact-page-title" className="min-w-0 flex-1 text-[14.5px] md:text-base font-extrabold tracking-[-0.015em] truncate">{artifactDisplayName(name)}</h1>
        {review && <NotesButton review={review} onPress={review.toggle} short />}
        {review?.wait && <NextResult artifact={artifact} onOpen={onOpenVersion} />}
        {actions}
      </header>

      <div className="relative flex-1 min-h-0 flex">
        <div role="status" className={NEWS_PLACE}><VersionNews artifact={artifact} wasOld={wasOld} onOpen={onOpenVersion} className={NEWS_LOOK} /></div>
        <div className="flex-1 min-w-0 min-h-0 flex flex-col">
          {sound}
          {!beside && (
            <>
              <div className={`flex-1 min-h-0 overflow-y-auto px-4 py-4 ${withKeyboard(GONE_WITH_KEYBOARD)}`}>{details}</div>
              {foot && <div className="px-4 py-3 border-t border-border-subtle flex-shrink-0">{foot}</div>}
            </>
          )}
        </div>
        {beside && (
          <aside aria-label="Details" className="flex flex-col w-[320px] lg:w-[380px] flex-shrink-0 border-l border-border-subtle bg-background">
            <div className="flex-1 min-h-0 overflow-y-auto px-4 py-5">{details}</div>
            {foot && <div className="px-4 py-3.5 border-t border-border-subtle flex-shrink-0">{foot}</div>}
          </aside>
        )}
      </div>
    </div>
  );
}
