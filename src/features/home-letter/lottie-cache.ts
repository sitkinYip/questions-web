import { z } from "zod";

const maxAnimationBytes = 10 * 1024 * 1024;
const canvasThreshold = 1024 * 1024;
const maxEntries = 3;
const lottieTimeout = 20_000;

const animationSchema = z
  .looseObject({
    w: z.number().positive(),
    h: z.number().positive(),
    fr: z.number().positive(),
    ip: z.number(),
    op: z.number(),
    layers: z.array(z.looseObject({ ty: z.number() })).min(1),
    segments: z.array(z.unknown()).max(0).optional(),
  })
  .refine(({ ip, op }) => op - ip >= 1);

async function readAnimation(url: string, signal: AbortSignal) {
  signal.throwIfAborted();
  const response = await fetch(url, { signal, credentials: "omit" });
  signal.throwIfAborted();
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
      signal.throwIfAborted();
      length += chunk.value.byteLength;
      if (length > maxAnimationBytes) throw new Error("信件动效超出大小上限");
      source += decoder.decode(chunk.value, { stream: true });
    }
    signal.throwIfAborted();
    const data = animationSchema.parse(JSON.parse(source + decoder.decode()));
    return { data, length };
  } finally {
    reader.releaseLock();
  }
}

// Only the two stateless module imports may be shared across accounts.
type PlayerModule = typeof import("lottie-web/build/player/lottie_light");
const modules = new Map<"canvas" | "svg", Promise<PlayerModule>>();

function loadPlayer(canvas: boolean) {
  const renderer = canvas ? "canvas" : "svg";
  const existing = modules.get(renderer);
  if (existing) return existing;
  const pending = canvas
    ? import("lottie-web/build/player/lottie_light_canvas")
    : import("lottie-web/build/player/lottie_light");
  modules.set(renderer, pending);
  void pending.catch(() => modules.delete(renderer));
  return pending;
}

interface Entry {
  controller: AbortController;
  deadline: number;
  data: ReturnType<typeof readAnimation>;
  pending: boolean;
}

// One cache per signed-in flow / editor, never a process-wide media store.
export class LottieCache {
  private entries = new Map<string, Entry>();

  private get(src: string) {
    const cached = this.entries.get(src);
    if (cached) {
      this.entries.delete(src);
      this.entries.set(src, cached);
      return cached;
    }
    if (this.entries.size >= maxEntries) {
      const oldest = this.entries.keys().next().value!;
      this.entries.get(oldest)?.controller.abort();
      this.entries.delete(oldest);
    }
    const controller = new AbortController();
    const { signal } = controller;
    const timeout = window.setTimeout(() => controller.abort(), lottieTimeout);
    signal.addEventListener("abort", () => window.clearTimeout(timeout), {
      once: true,
    });
    const entry: Entry = {
      controller,
      deadline: Date.now() + lottieTimeout,
      pending: true,
      // A StrictMode cleanup can cancel the first mount before it hits the wire.
      data: Promise.resolve()
        .then(() => readAnimation(src, signal))
        .catch((error) => {
          controller.abort();
          if (this.entries.get(src) === entry) this.entries.delete(src);
          throw error;
        })
        .finally(() => {
          entry.pending = false;
          window.clearTimeout(timeout);
        }),
    };
    this.entries.set(src, entry);
    return entry;
  }

  prepare(src: string, immersive: boolean) {
    const entry = this.get(src);
    const deadline = entry.pending
      ? entry.deadline
      : Date.now() + lottieTimeout;
    const ready = Promise.all([entry.data, loadPlayer(immersive)]).then(
      async ([{ data, length }, module]) => {
        const canvas = immersive || length > canvasThreshold;
        const player = canvas && !immersive ? await loadPlayer(true) : module;
        entry.controller.signal.throwIfAborted();
        return { data, canvas, player: player.default };
      },
    );
    return { ready, deadline };
  }

  cancel(src: string) {
    const entry = this.entries.get(src);
    if (!entry?.pending) return;
    this.entries.delete(src);
    entry.controller.abort();
  }

  clear() {
    for (const entry of this.entries.values()) entry.controller.abort();
    this.entries.clear();
  }
}
