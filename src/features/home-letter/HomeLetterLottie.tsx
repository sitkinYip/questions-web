import { useContext, useLayoutEffect, useRef, type CSSProperties } from "react";
import { StarRingEmblem } from "@/components/brand/StarRingEmblem";
import { OverlayContext } from "@/components/ui/overlay-context";
import type { LetterPlayer } from "./useLetterLottie";

export interface LottieProps {
  player: LetterPlayer;
  poster: string;
  hasPoster: boolean;
  onPosterChange: (url: string) => void;
  pure: boolean;
  title: string;
}

export function HomeLetterLottie({
  player,
  poster,
  pure,
  title,
  hasPoster,
  onPosterChange,
}: LottieProps) {
  const container = useRef<HTMLDivElement>(null);
  const overlay = useContext(OverlayContext);
  const visible = !overlay || overlay.activeId === "home-letter";
  const ready = player.status === "ready";
  const failed = player.status === "failed" || player.status === "idle";
  const fallback = pure && failed && !hasPoster;

  useLayoutEffect(() => {
    const host = container.current;
    if (!host || !ready || !visible) return;
    const { animation, stage, canvas } = player;
    host.append(stage);
    const motion =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    const synchronizePlayback = () => {
      if (motion?.matches) animation.goToAndStop(0, true);
      else animation.play();
    };
    let observer: ResizeObserver | undefined;
    if (canvas) {
      // A detached canvas starts at zero size. Redraw before the first paint.
      let width = stage.offsetWidth;
      let height = stage.offsetHeight;
      if (width && height) animation.resize();
      if (typeof ResizeObserver !== "undefined") {
        observer = new ResizeObserver(() => {
          if (width === stage.offsetWidth && height === stage.offsetHeight)
            return;
          width = stage.offsetWidth;
          height = stage.offsetHeight;
          if (width && height) animation.resize();
        });
        observer.observe(stage);
      }
    }
    synchronizePlayback();
    motion?.addEventListener("change", synchronizePlayback);
    return () => {
      motion?.removeEventListener("change", synchronizePlayback);
      observer?.disconnect();
      animation.pause();
      stage.remove();
    };
  }, [player, ready, visible]);

  return (
    <div
      className="home-letter__hero home-letter__hero--lottie"
      hidden={!hasPoster && failed && !pure}
      style={{ "--lottie-ratio": player.ratio } as CSSProperties}
      data-fallback={fallback || undefined}
      aria-hidden={ready || hasPoster}
    >
      {poster && !ready && (
        <img
          key={poster}
          src={poster}
          alt=""
          hidden={!hasPoster}
          onLoad={() => onPosterChange(poster)}
          onError={() => onPosterChange("")}
        />
      )}
      {!hasPoster && player.status === "loading" && (
        <div className="home-letter__loading" role="status">
          <div aria-hidden="true">
            <StarRingEmblem />
          </div>
          正在加载动效…
        </div>
      )}
      {fallback && (
        <div className="home-letter__fallback" role="status">
          <strong>{title}</strong>动效暂时无法播放
        </div>
      )}
      <div className="home-letter__lottie" ref={container} data-ready={ready} />
    </div>
  );
}
