import { useLayoutEffect, useRef, useState } from "react";
import type { AnimationItem } from "lottie-web/build/player/lottie_light";
import type { GameHomeLetter } from "@/api/game.contracts";
import { sanitizeMediaUrl } from "@/domain/content/parser";
import { LottieCache } from "./lottie-cache";

export type LetterPlayer =
  | { status: "idle" | "loading" | "failed"; ratio?: number }
  | {
      status: "ready";
      ratio: number;
      stage: HTMLDivElement;
      animation: AnimationItem;
      canvas: boolean;
    };

export function lottieSource(letter?: GameHomeLetter) {
  return letter?.heroType === "lottie"
    ? sanitizeMediaUrl(letter.heroUrl)
    : null;
}

export function useLetterLottie(letter?: GameHomeLetter) {
  const [cache] = useState(() => new LottieCache());
  const cancel = useRef<() => void>(undefined);
  const src = lottieSource(letter);
  const immersive = letter?.template === "immersive";
  const loop = letter?.heroLoop;
  const key = JSON.stringify([letter?.id, src, loop, immersive]);
  const [current, setCurrent] = useState<{ key: string; player: LetterPlayer }>(
    () => ({
      key,
      player: { status: src ? "loading" : "idle" },
    }),
  );
  if (current.key !== key) {
    setCurrent({ key, player: { status: src ? "loading" : "idle" } });
  }

  useLayoutEffect(() => () => cache.clear(), [cache]);
  // Loop and renderer changes replace the player, but keep the same download.
  useLayoutEffect(() => {
    if (src) return () => cache.cancel(src);
  }, [cache, src]);
  useLayoutEffect(() => {
    if (!src) return;
    const { ready, deadline } = cache.prepare(src, immersive);
    // Keep the real player off the page until its first frame is available.
    // The same wrapper moves into the dialog, including any decoded assets.
    const stage = document.createElement("div");
    let animation: AnimationItem | undefined;
    let disposed = false;
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      window.clearTimeout(timeout);
      const canvas = stage.querySelector("canvas");
      animation?.destroy();
      if (canvas) canvas.width = canvas.height = 0;
      stage.replaceChildren();
    };
    const stop = () => {
      cache.cancel(src);
      dispose();
    };
    const fail = () => {
      if (disposed) return;
      stop();
      setCurrent({ key, player: { status: "failed" } });
    };
    const timeout = window.setTimeout(fail, Math.max(0, deadline - Date.now()));
    cancel.current = stop;
    void ready
      .then(({ data, player, canvas }) => {
        if (disposed) return;
        if (Date.now() >= deadline) return fail();
        const ratio = data.w / data.h;
        animation = player.loadAnimation({
          container: stage,
          renderer: canvas ? "canvas" : "svg",
          // A canvas resize resets native paint styles but lottie-web's default
          // renderer still caches them. Use native save/restore and clear each
          // frame in composition coordinates, including in reduced-motion mode.
          rendererSettings: canvas
            ? {
                dpr: Math.min(window.devicePixelRatio || 1, 2),
                clearCanvas: false,
              }
            : undefined,
          // lottie-web rewrites layers and assets during initialization.
          animationData: structuredClone(data),
          autoplay: false,
          loop,
        });
        const loaded = () => {
          if (disposed || !animation) return;
          if (Date.now() >= deadline) return fail();
          window.clearTimeout(timeout);
          if (canvas) {
            const surface = stage.querySelector("canvas");
            animation.addEventListener("enterFrame", () => {
              surface?.getContext("2d")?.clearRect(0, 0, data.w, data.h);
            });
          }
          setCurrent({
            key,
            player: { status: "ready", ratio, stage, animation, canvas },
          });
        };
        animation.addEventListener("data_failed", fail);
        animation.addEventListener("error", fail);
        if (animation.isLoaded) loaded();
        else {
          setCurrent({ key, player: { status: "loading", ratio } });
          animation.addEventListener("DOMLoaded", loaded);
        }
      })
      .catch(fail);
    return () => {
      cancel.current = undefined;
      dispose();
    };
  }, [cache, key, src, immersive, loop]);

  return {
    player: current.player,
    cache,
    cancelLoading: () => cancel.current?.(),
  };
}
