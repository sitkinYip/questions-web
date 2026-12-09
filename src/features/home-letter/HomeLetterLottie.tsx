import { useEffect, useRef, useState } from "react";
import type { AnimationItem } from "lottie-web/build/player/lottie_light";
import { z } from "zod";

const maxAnimationBytes = 1024 * 1024;
const animationSchema = z
  .looseObject({
    w: z.number().positive(),
    h: z.number().positive(),
    fr: z.number().positive(),
    ip: z.number(),
    op: z.number(),
    layers: z.array(z.looseObject({ ty: z.number() })),
    segments: z.array(z.unknown()).max(0).optional(),
  })
  .refine(({ ip, op }) => op - ip >= 1);

async function readAnimation(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal, credentials: "omit" });
  const bytes = Number(response.headers.get("content-length"));
  if (!response.ok || !response.body || bytes > maxAnimationBytes)
    throw new Error("无法加载信件动效");

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let length = 0;
  let source = "";
  try {
    for (
      let chunk = await reader.read();
      !chunk.done;
      chunk = await reader.read()
    ) {
      length += chunk.value.byteLength;
      if (length > maxAnimationBytes) throw new Error("信件动效超出大小上限");
      source += decoder.decode(chunk.value, { stream: true });
    }
    return animationSchema.parse(JSON.parse(source + decoder.decode()));
  } finally {
    reader.releaseLock();
  }
}

export function HomeLetterLottie({
  src,
  poster,
  loop,
}: {
  src: string;
  poster: string;
  loop: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);
  const hasPoster = poster && !posterFailed;

  useEffect(() => {
    const stage = container.current;
    if (!stage || !src) return;
    const controller = new AbortController();
    const motion =
      typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    let animation: AnimationItem | undefined;
    let loaded = false;
    const dispose = () => {
      controller.abort();
      const instance = animation;
      animation = undefined;
      instance?.destroy();
    };
    const synchronizePlayback = () => {
      if (!animation || !loaded) return;
      if (motion?.matches) animation.goToAndStop(0, true);
      else animation.play();
    };
    const fail = () => {
      if (controller.signal.aborted) return;
      window.clearTimeout(timeout);
      dispose();
      setReady(false);
    };
    const timeout = window.setTimeout(fail, 10_000);
    motion?.addEventListener("change", synchronizePlayback);

    // 限量读取数据，播放器只在有动画的信件中按需加载。
    void Promise.all([
      readAnimation(src, controller.signal),
      import("lottie-web/build/player/lottie_light"),
    ])
      .then(([animationData, { default: player }]) => {
        if (controller.signal.aborted) return;
        animation = player.loadAnimation({
          container: stage,
          renderer: "svg",
          animationData,
          autoplay: false,
          loop,
        });
        animation.addEventListener("DOMLoaded", () => {
          loaded = true;
          window.clearTimeout(timeout);
          synchronizePlayback();
          if (!controller.signal.aborted) setReady(true);
        });
        animation.addEventListener("data_failed", fail);
        animation.addEventListener("error", fail);
      })
      .catch(fail);

    return () => {
      window.clearTimeout(timeout);
      motion?.removeEventListener("change", synchronizePlayback);
      dispose();
    };
  }, [src, loop]);

  return (
    <div
      className="home-letter__hero home-letter__hero--lottie"
      hidden={!hasPoster && !ready}
      aria-hidden="true"
    >
      {hasPoster && !ready && (
        <img src={poster} alt="" onError={() => setPosterFailed(true)} />
      )}
      <div className="home-letter__lottie" ref={container} data-ready={ready} />
    </div>
  );
}
