import { useLayoutEffect, useRef, useState } from "react";
import type {
  MultiQuestClue,
  QuestClue,
  QuestFinalDestination,
  QuestRank,
} from "@/domain/quest/types";
import type { MediaViewerState } from "@/features/media/MediaViewer";

export interface AnswerBurstState {
  title: string;
  xpDelta: number;
  nextIndex: number | null;
  hasClues: boolean;
  autoContinue?: { target: "clues" | "next"; delay: number };
}

export type PresentationStep =
  | { type: "burst"; burst: AnswerBurstState }
  | { type: "clue"; clue: QuestClue }
  | { type: "completion"; variant: "multi" | "final" }
  | { type: "combination"; clue: MultiQuestClue }
  | { type: "destination"; destination: QuestFinalDestination }
  | { type: "advance"; index: number; delay: number }
  | { type: "rank"; rank: QuestRank };

interface PresentationLayers {
  burst: AnswerBurstState | null;
  media: MediaViewerState;
  textClue: QuestClue | null;
  completion: { variant: "multi" | "final" } | null;
  combination: MultiQuestClue | null;
  destination: QuestFinalDestination | null;
  rank: QuestRank | null;
}

const emptyLayers: PresentationLayers = {
  burst: null,
  media: null,
  textClue: null,
  completion: null,
  combination: null,
  destination: null,
  rank: null,
};

/** Display sequencing only. The server has already judged and settled answers. */
export function useGamePresentation(onAdvance: (index: number) => void) {
  const [layers, setLayers] = useState(emptyLayers);
  const { burst, media, textClue, completion, combination, destination, rank } =
    layers;
  const current = useRef(emptyLayers);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const queue = useRef<PresentationStep[]>([]);
  const timer = useRef<number | null>(null);
  const navigate = useRef(onAdvance);
  useLayoutEffect(() => {
    navigate.current = onAdvance;
  }, [onAdvance]);
  useLayoutEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = null;
      queue.current = [];
      current.current = emptyLayers;
    },
    [],
  );

  function updateLayers(changes: Partial<PresentationLayers>) {
    current.current = { ...current.current, ...changes };
    setLayers(current.current);
  }
  function closeLayer<K extends keyof PresentationLayers>(
    layer: K,
    expected = layers[layer],
  ) {
    // Claim this instance before React renders again. Stale events cannot close its successor.
    if (!expected || current.current[layer] !== expected) return false;
    updateLayers({ [layer]: null });
    return true;
  }
  function clearTimer() {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  }
  function next() {
    const step = queue.current.shift();
    if (!step) return;
    switch (step.type) {
      case "burst": {
        const shown = { ...step.burst };
        updateLayers({ burst: shown });
        if (shown.autoContinue) {
          timer.current = window.setTimeout(
            () => closeBurst(shown, true),
            shown.autoContinue.delay,
          );
        }
        return;
      }
      case "clue":
        if (step.clue.kind === "text") {
          updateLayers({ textClue: { ...step.clue } });
          return;
        }
        if (step.clue.kind === "image" && step.clue.imageUrls.length) {
          updateLayers({
            media: { type: "images", urls: step.clue.imageUrls, index: 0 },
          });
          return;
        }
        if (step.clue.kind === "video" && step.clue.url) {
          updateLayers({
            media: { type: "video", url: step.clue.url, clueId: step.clue.id },
          });
          return;
        }
        next();
        return;
      case "completion":
        updateLayers({ completion: { variant: step.variant } });
        return;
      case "combination":
        updateLayers({ combination: { ...step.clue } });
        return;
      case "destination":
        updateLayers({ destination: { ...step.destination } });
        return;
      case "rank":
        updateLayers({ rank: { ...step.rank } });
        return;
      case "advance":
        if (step.delay) {
          timer.current = window.setTimeout(() => {
            timer.current = null;
            navigate.current(step.index);
            next();
          }, step.delay);
        } else {
          navigate.current(step.index);
          next();
        }
    }
  }
  function reset() {
    queue.current = [];
    clearTimer();
    updateLayers(emptyLayers);
    setVideoPlaying(false);
  }
  function start(steps: PresentationStep[]) {
    reset();
    queue.current = [...steps];
    next();
  }
  function closeMedia(ended = false) {
    if (ended && media?.type !== "video") return;
    if (!closeLayer("media")) return;
    // Closing a video early cancels only auto-next, leaving later clues and rank intact.
    if (media?.type === "video" && !ended) {
      queue.current = queue.current.filter((step) => step.type !== "advance");
    }
    setVideoPlaying(false);
    next();
  }
  function closeBurst(shown: AnswerBurstState | null, shouldAdvance: boolean) {
    if (!shown || !closeLayer("burst", shown)) return;
    clearTimer();
    if (shown.autoContinue?.target !== "clues") {
      queue.current = queue.current.filter((step) => step.type !== "advance");
      if (shouldAdvance && shown.nextIndex !== null) {
        navigate.current(shown.nextIndex);
      }
    }
    next();
  }
  function closeAndContinue(layer: keyof PresentationLayers) {
    if (closeLayer(layer)) next();
  }
  return {
    burst,
    media,
    videoPlaying,
    setVideoPlaying: (playing: boolean) => {
      if (media?.type === "video" && current.current.media === media) {
        setVideoPlaying(playing);
      }
    },
    textClue,
    completion: completion?.variant ?? null,
    combination,
    destination,
    rank,
    busy: Boolean(
      burst ||
      media ||
      textClue ||
      completion ||
      combination ||
      destination ||
      rank,
    ),
    start,
    reset,
    continueBurst: () => closeBurst(burst, true),
    dismissBurst: () => closeBurst(burst, false),
    openImages: (urls: readonly string[], index = 0) => {
      if (urls.length) {
        setVideoPlaying(false);
        updateLayers({
          media: {
            type: "images",
            urls,
            index: Math.min(Math.max(0, index), urls.length - 1),
          },
        });
      }
    },
    openVideo: (url: string, poster?: string) => {
      setVideoPlaying(false);
      updateLayers({ media: { type: "video", url, poster } });
    },
    openText: (clue: QuestClue) => updateLayers({ textClue: { ...clue } }),
    openCombination: (clue: MultiQuestClue) =>
      updateLayers({ combination: { ...clue } }),
    changeImageIndex: (index: number) => {
      if (media?.type === "images" && current.current.media === media) {
        updateLayers({ media: { ...media, index } });
      }
    },
    closeMedia: () => closeMedia(),
    videoEnded: () => closeMedia(true),
    closeText: () => closeAndContinue("textClue"),
    continueCompletion: () => closeAndContinue("completion"),
    closeCombination: () => closeAndContinue("combination"),
    closeDestination: () => closeAndContinue("destination"),
    closeRank: () => closeAndContinue("rank"),
  };
}
