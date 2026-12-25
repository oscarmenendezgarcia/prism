/**
 * The page of a video: a room where the video fills what there is, and whose lights go down while
 * it plays. The controls are ours, get out of the way when nobody touches anything, and come back
 * with a touch, the mouse or a key. What else there is to say of it (what it waits for, its
 * issues, its versions) is beside it on a computer, and in a sheet on a phone.
 *
 * Three shapes: with room beside it, the video under the bar at the top and its controls on it;
 * on a phone, one that is wide has them below, and one that is tall takes the whole screen, as
 * any does with the phone lying down. The <video> is the same element in all three.
 */

import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { artifactContentUrl, hasArtifactContent } from '@/api/client';
import { StatusDot, doneLabel, useSpaceStatuses } from '@/components/artifacts/ArtifactProgress';
import { DownloadLink, LoadFailed, Placeholder } from '@/components/artifacts/ArtifactViewer';
import { SeekBar } from '@/components/artifacts/SeekBar';
import { WaitPanel } from '@/components/board/WaitPanel';
import { BottomSheet } from '@/components/shared/BottomSheet';
import { Button } from '@/components/shared/Button';
import { BAR_BUTTON, BAR_BUTTON_IDLE, BAR_BUTTON_QUIET, BAR_BUTTON_ROUND, BAR_BUTTON_WORD, BAR_ICON } from '@/components/shared/barButton';
import { useIdle } from '@/hooks/useIdle';
import { useMediaQuery, WIDE_LAYOUT } from '@/hooks/useMediaQuery';
import { useVideo } from '@/hooks/useVideo';
import { artifactDisplayName, publishedLine, statusOf } from '@/utils/artifacts';
import { clock } from '@/utils/clock';
import { isTouch } from '@/utils/platform';
import type { ArtifactDetail } from '@/types';

/** What an arrow key moves it. */
const SKIP_S = 5;
/** How often the light of the video on the walls changes, which is slower than the video. */
const GLOW_MS = 160;

/** Safari's own full screen, the only one an iPhone has: with AirPlay, and the controls people know. */
type SafariVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };

interface VideoRoomProps {
  spaceId: string;
  artifact: ArtifactDetail;
  /** The dialog this fills: its keys work anywhere in it. */
  page: React.RefObject<HTMLElement | null>;
  /** Whether it already had a newer version when it was opened. */
  wasOld: boolean;
  /** What the bar at the top has, as on the page of any artifact: on the left, and on the right. */
  back: React.ReactNode;
  actions: React.ReactNode;
  /** Its issues and its versions. */
  links: React.ReactNode;
  detailsOpen: boolean;
  onDetails: (open: boolean) => void;
  onOpenVersion: (id: string) => void;
  /** What it waited for was answered. */
  onAnswered: () => void;
}

function Control({ icon, label, onClick, disabled }: { icon: string; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label} title={label} className={`${BAR_BUTTON} ${BAR_BUTTON_ROUND} ${BAR_BUTTON_IDLE} disabled:opacity-40`}>
      <span className={BAR_ICON} aria-hidden="true">{icon}</span>
    </button>
  );
}

export function VideoRoom({ spaceId, artifact, page, wasOld, back, actions, links, detailsOpen, onDetails, onOpenVersion, onAnswered }: VideoRoomProps) {
  const { id, name, producer, cards, replacedBy, version } = artifact;
  const player = useVideo();
  const { video, width, height, duration, second, playing, stalled, muted, toggle, seek } = player;
  const [problem, setProblem] = useState<'unplayable' | 'failed' | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const room = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const glow = useRef<HTMLCanvasElement>(null);
  const details = useRef<HTMLDivElement>(null);
  const detailsId = useId();
  const statuses = useSpaceStatuses();

  const beside = useMediaQuery(WIDE_LAYOUT);
  const lying = useMediaQuery('(orientation: landscape)');
  const tall = height > width;
  // It takes the whole screen, and the bar at the top is on it too.
  const whole = !beside && !problem && (tall || lying);

  // Whoever is on a control with the keyboard goes on seeing it.
  const { idle, wake } = useIdle(playing, () => Boolean(room.current?.querySelector('[data-hides] :focus-visible')));
  const hides = `transition-opacity duration-slow ease-default ${idle ? 'opacity-0' : ''}`;

  useLayoutEffect(() => {
    if (width && height) stage.current?.style.setProperty('--video-ratio', String(width / height));
  }, [width, height]);

  // ── The light of the video on the walls ──
  useEffect(() => {
    if (!playing || whole) return undefined;
    const paint = () => { if (video.current) glow.current?.getContext('2d')?.drawImage(video.current, 0, 0, glow.current.width, glow.current.height); };
    paint();
    const timer = window.setInterval(paint, GLOW_MS);
    return () => window.clearInterval(timer);
  }, [playing, whole, video]);

  // ── Full screen ──
  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement !== null && document.fullscreenElement === stage.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggleFullscreen = () => {
    const el = video.current as SafariVideo | null;
    if (fullscreen) void document.exitFullscreen();
    // Under a finger, the one of the system where there is one; with a mouse, the room's.
    else if (el?.webkitEnterFullscreen && (isTouch() || !stage.current?.requestFullscreen)) el.webkitEnterFullscreen();
    // Refused, it goes on where it is.
    else stage.current?.requestFullscreen?.().catch(() => {});
  };

  // ── Keyboard ──
  const onKey = useRef<(e: KeyboardEvent) => void>(() => {});
  onKey.current = (e) => {
    wake();
    const at = e.target as HTMLElement;
    if (e.metaKey || e.ctrlKey || e.altKey || at.closest('textarea, input:not([type="range"])')) return;
    if (e.key === ' ' && !at.closest('button, a')) {
      e.preventDefault();
      toggle();
    } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !at.closest('input')) {
      e.preventDefault();
      seek((video.current?.currentTime ?? 0) + (e.key === 'ArrowLeft' ? -SKIP_S : SKIP_S));
    }
  };
  useEffect(() => {
    const el = page.current;
    const listener = (e: KeyboardEvent) => onKey.current(e);
    el?.addEventListener('keydown', listener);
    return () => el?.removeEventListener('keydown', listener);
  }, [page]);

  // ── A finger, with the controls out of sight: it brings them back, and does nothing else ──
  const onlyWakes = useRef(false);
  const underFinger = {
    onPointerDownCapture: (e: React.PointerEvent) => { onlyWakes.current = idle && e.pointerType !== 'mouse'; },
    onClickCapture: (e: React.MouseEvent) => {
      if (!onlyWakes.current) return;
      onlyWakes.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };

  const onError = async (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const cut = e.currentTarget.error?.code === MediaError.MEDIA_ERR_NETWORK;
    // A browser says the same of what it cannot play and of what never came: the server knows.
    setProblem(!cut && await hasArtifactContent(spaceId, id) ? 'unplayable' : 'failed');
  };

  // ── Pieces ──
  const title = (look: string) => <h1 id="artifact-page-title" className={`font-extrabold text-text-primary ${look}`}>{artifactDisplayName(name)}</h1>;

  const status = producer && statusOf(producer.statusId, producer.category, statuses);
  const pill = (
    <button
      type="button"
      onClick={() => onDetails(true)}
      aria-haspopup="dialog"
      aria-expanded={detailsOpen}
      data-testid="video-details"
      className={`${BAR_BUTTON} gap-2 pl-3 pr-2 min-w-0 max-w-full flex-shrink ${whole ? 'bg-text-primary/[0.18]' : 'bg-surface-variant'} text-text-primary`}
    >
      {producer && cards.total === 0 && <StatusDot statusId={producer.statusId} category={producer.category} />}
      <span className="truncate">{cards.total > 0 ? doneLabel(cards.done, cards.total) : producer ? `${producer.key ?? producer.title} · ${status!.name}` : 'Not linked'}</span>
      <span className={BAR_ICON} aria-hidden="true">expand_less</span>
    </button>
  );

  const news = (look: string) => (
    <div role="status" data-hides className={`${look} ${hides}`}>
      {replacedBy && (
        <div data-testid="artifact-replaced" className={`flex items-center gap-3 text-[13px] font-medium text-text-primary whitespace-nowrap ${whole ? '' : 'rounded-full bg-surface-elevated shadow-lg p-1.5 pl-4 animate-fade-in-up'}`}>
          {wasOld ? `This is version ${version}` : `Version ${replacedBy.version} is here`}
          <Button variant="secondary" size="sm" className="max-sm:touch-hit" onClick={() => onOpenVersion(replacedBy.id)}>Open<span className="sr-only"> version {replacedBy.version}</span></Button>
        </div>
      )}
    </div>
  );

  const play = { icon: playing ? 'pause' : 'play_arrow', label: playing ? 'Pause' : 'Play' };
  const sound = <Control icon={muted ? 'volume_off' : 'volume_up'} label={muted ? 'Unmute' : 'Mute'} onClick={() => { if (video.current) video.current.muted = !muted; }} />;
  const screen = <Control icon={fullscreen ? 'fullscreen_exit' : 'fullscreen'} label={fullscreen ? 'Exit full screen' : 'Full screen'} onClick={toggleFullscreen} disabled={!width} />;
  // Out of sight, a finger on it would move the video: it goes through, to what brings the controls back.
  const bar = <SeekBar player={player} className={idle ? 'pointer-events-none' : ''} />;
  const time = 'text-[13px] font-semibold tabular-nums';
  const total = duration === null ? '' : clock(duration);
  const facts = [duration !== null && total, width > 0 && `${width} × ${height}`, publishedLine(artifact)].filter(Boolean).join(' · ');

  /** On the video, where it has them. */
  const over = (
    <div data-hides className={`dark absolute inset-x-0 bottom-0 flex flex-col text-text-primary bg-linear-to-t from-surface-sunken/80 via-surface-sunken/40 to-transparent ${whole ? 'gap-3 px-4 pt-28 pb-3.5' : 'gap-1 px-6 pt-16 pb-4'} ${hides}`}>
      {whole && !fullscreen && (
        <div className="flex flex-col landscape:flex-row landscape:items-center gap-2.5 min-w-0">
          {news('')}
          {title('text-xl leading-tight tracking-[-0.02em] line-clamp-2 landscape:order-first landscape:flex-1')}
          <div className="flex min-w-0">{pill}</div>
        </div>
      )}
      {bar}
      <div className="flex items-center gap-2">
        <Control {...play} onClick={toggle} />
        <span className={time}>{clock(second)}{total && ` / ${total}`}</span>
        <span className="flex-1" />
        {sound}
        {screen}
      </div>
    </div>
  );

  const about = (
    <div ref={details} tabIndex={-1} className="flex flex-col gap-5 outline-none">
      {producer?.waitingFor && (
        <WaitPanel
          key={`${producer.id}-${producer.waitingFor.kind}`}
          wait={producer.waitingFor}
          spaceId={spaceId}
          taskId={producer.id}
          // What had the focus goes with it.
          onChanged={() => { onAnswered(); details.current?.focus(); }}
        />
      )}
      <p className="text-[13px] text-text-tertiary" data-testid="video-facts">{facts}</p>
      {links}
    </div>
  );

  return (
    <div
      ref={room}
      onPointerMove={wake}
      onPointerDown={wake}
      onFocus={wake}
      data-testid="video-room"
      data-lights={playing ? 'off' : 'on'}
      className={`relative flex-1 min-h-0 flex flex-col overflow-hidden bg-background text-text-primary transition-colors duration-lights ease-default ${playing || whole ? 'dark' : ''}`}
    >
      <canvas ref={glow} width={32} height={18} aria-hidden="true" className={`absolute -inset-[12%] w-[124%] h-[124%] blur-[64px] saturate-125 pointer-events-none transition-opacity duration-lights ease-default ${playing && !whole ? 'opacity-40' : 'opacity-0'}`} />

      {/* ── Top bar ── */}
      <header
        {...underFinger}
        data-hides
        className={`${fullscreen ? 'hidden' : 'flex'} items-center gap-2 md:gap-3 h-header px-2 md:px-5 flex-shrink-0 z-10 ${hides} ${
          whole ? 'absolute inset-x-0 top-0 bg-linear-to-b from-surface-sunken/60 to-transparent [&_:is(button,a)]:bg-surface-sunken/50' : 'relative'
        }`}
      >
        {back}
        <div className="min-w-0 flex-1">{beside && title('text-base tracking-[-0.015em] truncate')}</div>
        {beside && (
          <button type="button" onClick={() => onDetails(!detailsOpen)} aria-expanded={detailsOpen} aria-controls={detailsId} data-testid="video-details" className={`${BAR_BUTTON} ${BAR_BUTTON_WORD} ${BAR_BUTTON_QUIET}`}>
            <span className={BAR_ICON} aria-hidden="true">side_navigation</span>
            Details
          </button>
        )}
        {actions}
      </header>

      <div className="relative flex-1 min-h-0 flex">
        <div {...underFinger} className="relative flex-1 min-w-0 min-h-0 flex flex-col">
          {!whole && news('absolute left-1/2 top-2 -translate-x-1/2 z-10')}

          {/* ── The video ── */}
          <div className={`flex-1 min-h-0 @container-size grid justify-items-center ${beside ? 'items-start' : 'items-center'}`}>
            {problem === 'failed' ? <LoadFailed onRetry={() => setProblem(null)} />
              : problem === 'unplayable' ? (
                <Placeholder icon="videocam_off" role="alert">
                  <p>This browser cannot play this video. Download it to watch it in another app.</p>
                  <div className="mt-3"><DownloadLink spaceId={spaceId} artifact={artifact} label={`Download ${name}`} /></div>
                </Placeholder>
              ) : (
                <div
                  ref={stage}
                  className={`relative overflow-hidden bg-surface-sunken [--video-ratio:calc(16/9)] ${fullscreen ? 'dark' : ''} ${idle ? 'cursor-none' : ''} ${
                    whole ? 'w-full h-full'
                      : beside && tall ? 'aspect-(--video-ratio) w-[min(100cqw,(100cqh_-_1.5rem)*var(--video-ratio))] rounded-[14px]'
                        : 'aspect-(--video-ratio) w-[min(100cqw,100cqh*var(--video-ratio))]'
                  }`}
                >
                  <video
                    ref={video}
                    // Safari on a phone shows no frame of a video until it plays, unless it is asked for one.
                    src={`${artifactContentUrl(spaceId, id)}#t=0.001`}
                    playsInline
                    preload="metadata"
                    aria-label={name}
                    data-testid="artifact-video"
                    {...player.events}
                    onLoadedMetadata={(e) => {
                      if (e.currentTarget.videoWidth === 0) setProblem('unplayable');
                      player.events.onLoadedMetadata!();
                    }}
                    onError={(e) => { void onError(e); }}
                    onClick={toggle}
                    className="block w-full h-full object-contain"
                  />
                  {/* For the eye: a press on it goes to the video, and the button with a name is among the controls. */}
                  <span
                    aria-hidden="true"
                    className={`dark absolute inset-0 m-auto size-14 rounded-full grid place-items-center bg-surface-sunken/60 text-text-primary pointer-events-none transition-[opacity,scale] duration-base ease-out ${
                      stalled ? 'delay-300' : playing || (!beside && !whole) ? 'opacity-0 scale-[0.96]' : ''
                    }`}
                  >
                    <span className={`material-symbols-outlined text-[30px] leading-none ${stalled ? 'animate-spin' : 'icon-filled'}`}>{stalled ? 'progress_activity' : 'play_arrow'}</span>
                  </span>
                  {(beside || whole || fullscreen) && over}
                </div>
              )}
          </div>

          {/* ── A phone held up, with a video that is wide: what it is and its controls, below it ── */}
          {!beside && !whole && (
            <div data-hides className={`relative flex flex-col gap-3.5 px-5 pt-3 pb-5 flex-shrink-0 ${hides}`}>
              <div className="flex flex-col items-start gap-2.5 min-w-0">
                {title('text-2xl leading-[1.15] tracking-[-0.02em] line-clamp-2 break-words')}
                {pill}
              </div>
              {!problem && (
                <>
                  <div>
                    {bar}
                    <div className={`flex justify-between ${time}`}><span>{clock(second)}</span><span>{total}</span></div>
                  </div>
                  <div className="flex items-center justify-between">
                    {sound}
                    <button type="button" onClick={toggle} aria-label={play.label} className="grid place-items-center size-16 rounded-full bg-text-primary text-background press focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background">
                      <span className="material-symbols-outlined icon-filled text-[34px] leading-none" aria-hidden="true">{play.icon}</span>
                    </button>
                    {screen}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {beside && (
          <aside id={detailsId} aria-label="Details" className={`${detailsOpen && !fullscreen ? 'flex' : 'hidden'} flex-col w-[380px] flex-shrink-0 border-l border-border-subtle bg-background`}>
            <div className="flex-1 min-h-0 overflow-y-auto px-4 py-5">{about}</div>
          </aside>
        )}
      </div>

      {!beside && (
        <BottomSheet open={detailsOpen} onClose={() => onDetails(false)} label="Details" dark={playing} keeps>
          <div className="px-4 pt-2 pb-5">{about}</div>
        </BottomSheet>
      )}
    </div>
  );
}
