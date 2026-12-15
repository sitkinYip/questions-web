import { useCallback, useRef, useState } from "react";
import {
  CornersOutIcon,
  SpeakerHighIcon,
  SpeakerSlashIcon,
} from "@phosphor-icons/react";
import type { GameHomeLetter } from "@/api/game.contracts";
import type { MediaViewerState } from "@/features/media/MediaViewer";
import { HomeLetterLottie, type LottieProps } from "./HomeLetterLottie";
import { isPureLottie } from "./presentation";

interface HeroProps {
  letter: GameHomeLetter;
  onPreview: (media: MediaViewerState) => void;
}

export function HomeLetterHero({
  letter,
  onPreview,
  ...lottie
}: HeroProps & Pick<LottieProps, "player" | "hasPoster" | "onPosterChange">) {
  const { heroType, heroUrl, heroPosterUrl } = letter;
  switch (heroType) {
    case "image":
      return heroUrl ? (
        <button
          type="button"
          className="home-letter__hero home-letter__hero--image rich-media-trigger"
          aria-label="放大查看信件主图"
          onClick={() =>
            onPreview({ type: "images", urls: [heroUrl], index: 0 })
          }
        >
          <img src={heroUrl} alt="" />
        </button>
      ) : null;
    case "video":
      return heroUrl ? (
        <HomeLetterVideo key={heroUrl} letter={letter} onPreview={onPreview} />
      ) : null;
    case "lottie":
      return (
        <HomeLetterLottie
          key={heroUrl}
          {...lottie}
          pure={isPureLottie(letter)}
          title={letter.title}
          poster={heroPosterUrl}
        />
      );
    case "none":
      return null;
  }
}

function HomeLetterVideo({ letter, onPreview }: HeroProps) {
  const { heroUrl, heroPosterUrl, heroLoop } = letter;
  const poster = heroPosterUrl || undefined;
  const video = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);
  const [progress, setProgress] = useState(0);
  const attachVideo = useCallback((element: HTMLVideoElement | null) => {
    video.current = element;
    if (element) element.defaultMuted = true;
  }, []);

  return (
    <div className="home-letter__hero home-letter__hero--video">
      <video
        ref={attachVideo}
        src={heroUrl}
        poster={poster}
        autoPlay
        muted={muted}
        playsInline
        loop={heroLoop}
        onTimeUpdate={({ currentTarget }) => {
          const { currentTime, duration } = currentTarget;
          setProgress(
            Number.isFinite(duration) && duration > 0
              ? Math.max(0, Math.min(currentTime / duration, 1))
              : 0,
          );
        }}
        onVolumeChange={({ currentTarget }) => setMuted(currentTarget.muted)}
      />
      <div className="home-letter__video-controls">
        <button
          type="button"
          aria-label={muted ? "轻触开声" : "有声，点击静音"}
          onClick={() => {
            const element = video.current;
            if (!element) return;
            element.muted = !element.muted;
            setMuted(element.muted);
            if (!element.muted && element.paused)
              void element.play()?.catch(() => {});
          }}
        >
          {muted ? (
            <SpeakerSlashIcon size={16} aria-hidden="true" />
          ) : (
            <SpeakerHighIcon size={16} aria-hidden="true" />
          )}
          {muted ? "轻触开声" : "有声"}
        </button>
        <button
          type="button"
          aria-label="全屏播放信件视频"
          onClick={() => {
            video.current?.pause();
            onPreview({ type: "video", url: heroUrl, poster });
          }}
        >
          <CornersOutIcon size={17} aria-hidden="true" />
        </button>
      </div>
      <div className="home-letter__video-progress" aria-hidden="true">
        <div style={{ transform: `scaleX(${progress})` }} />
      </div>
    </div>
  );
}
