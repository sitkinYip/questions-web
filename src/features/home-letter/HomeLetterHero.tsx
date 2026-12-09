import { useCallback, useRef, useState } from "react";
import {
  CornersOutIcon,
  SpeakerHighIcon,
  SpeakerSlashIcon,
} from "@phosphor-icons/react";
import type { GameHomeLetter } from "@/api/game.contracts";
import type { MediaViewerState } from "@/features/media/MediaViewer";
import { HomeLetterLottie } from "./HomeLetterLottie";

interface HeroProps {
  letter: GameHomeLetter;
  onPreview: (media: MediaViewerState) => void;
}

export function HomeLetterHero({ letter, onPreview }: HeroProps) {
  const { heroType, heroUrl, heroPosterUrl, heroLoop } = letter;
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
        <HomeLetterVideo letter={letter} onPreview={onPreview} />
      ) : null;
    case "lottie":
      return (
        <HomeLetterLottie
          src={heroUrl}
          poster={heroPosterUrl}
          loop={heroLoop}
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
