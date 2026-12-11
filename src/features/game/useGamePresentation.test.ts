import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import {
  useGamePresentation,
  type PresentationStep,
} from "@/features/game/useGamePresentation";
import type { QuestClue } from "@/domain/quest/types";

const video: QuestClue = {
  id: "video",
  kind: "video",
  content: "",
  autoPlay: true,
  imageUrls: [],
  url: "https://assets.example/clue.mp4",
};
const textClue: QuestClue = {
  id: "text",
  kind: "text",
  content: "文字线索",
  autoPlay: true,
  imageUrls: [],
};
const automaticClueBurst: PresentationStep = {
  type: "burst",
  burst: {
    title: "回答正确",
    xpDelta: 50,
    nextIndex: null,
    hasClues: true,
    autoContinue: { target: "clues", delay: 1800 },
  },
};
const rank = { code: "2", name: "旅人", isSpecial: false, numericValue: 2 };

afterEach(() => vi.useRealTimers());

it.each([
  { advanceAfterClues: true, closeWith: "timer" },
  { advanceAfterClues: true, closeWith: "button" },
  { advanceAfterClues: true, closeWith: "dismiss" },
  { advanceAfterClues: false, closeWith: "timer" },
  { advanceAfterClues: false, closeWith: "dismiss" },
])(
  "runs autoplay clues after $closeWith with auto-next $advanceAfterClues",
  ({ advanceAfterClues, closeWith }) => {
    vi.useFakeTimers();
    const advance = vi.fn();
    const { result } = renderHook(() => useGamePresentation(advance));
    const steps: PresentationStep[] = [
      automaticClueBurst,
      { type: "clue", clue: video },
      { type: "clue", clue: textClue },
    ];
    if (advanceAfterClues) steps.push({ type: "advance", index: 1, delay: 0 });
    steps.push({ type: "rank", rank });
    act(() => result.current.start(steps));
    expect(result.current.burst).not.toBeNull();
    expect(result.current.media).toBeNull();
    const { continueBurst, dismissBurst } = result.current;
    if (closeWith === "timer") {
      act(() => vi.advanceTimersByTime(1799));
      expect(result.current.burst).not.toBeNull();
      expect(result.current.media).toBeNull();
      act(() => vi.advanceTimersByTime(1));
    } else {
      act(closeWith === "button" ? continueBurst : dismissBurst);
    }

    expect(result.current.burst).toBeNull();
    expect(result.current.media?.type).toBe("video");
    act(() => {
      continueBurst();
      dismissBurst();
      vi.advanceTimersByTime(1800);
    });
    expect(result.current.media?.type).toBe("video");
    expect(result.current.textClue).toBeNull();
    expect(advance).not.toHaveBeenCalled();

    const { videoEnded } = result.current;
    act(() => {
      videoEnded();
      videoEnded();
    });
    expect(result.current.textClue).toEqual(textClue);
    expect(advance).not.toHaveBeenCalled();
    const { closeText } = result.current;
    act(() => {
      closeText();
      closeText();
    });
    expect(result.current.rank).toEqual(rank);
    expect(advance).toHaveBeenCalledTimes(advanceAfterClues ? 1 : 0);
    if (advanceAfterClues) expect(advance).toHaveBeenCalledWith(1);
  },
);

it("keeps later clues and rank after manually closing a video during playback", () => {
  vi.useFakeTimers();
  const advance = vi.fn();
  const { result } = renderHook(() => useGamePresentation(advance));
  act(() =>
    result.current.start([
      automaticClueBurst,
      { type: "clue", clue: video },
      { type: "clue", clue: textClue },
      { type: "advance", index: 1, delay: 0 },
      { type: "rank", rank },
    ]),
  );
  act(() => result.current.continueBurst());
  expect(result.current.media?.type).toBe("video");
  const { closeMedia, videoEnded } = result.current;
  act(() => {
    closeMedia();
    videoEnded();
  });
  expect(result.current.media).toBeNull();
  expect(result.current.textClue).toEqual(textClue);
  act(() => result.current.closeText());
  expect(result.current.rank).toEqual(rank);
  expect(advance).not.toHaveBeenCalled();
});

it("opens separate video clues sharing a source and ignores stale ended callbacks", () => {
  const advance = vi.fn();
  const { result } = renderHook(() => useGamePresentation(advance));
  act(() =>
    result.current.start([
      { type: "clue", clue: video },
      { type: "clue", clue: { ...video, id: "second-video" } },
      { type: "advance", index: 1, delay: 0 },
    ]),
  );
  const firstEnd = result.current.videoEnded;
  act(() => {
    firstEnd();
    firstEnd();
  });
  expect(result.current.media).toMatchObject({
    clueId: "second-video",
    url: video.url,
  });
  expect(advance).not.toHaveBeenCalled();
  act(() => result.current.videoEnded());
  expect(advance).toHaveBeenCalledExactlyOnceWith(1);
});

it.each(["timer", "button", "dismiss"])(
  "handles %s on a 1500ms auto-next burst without clues",
  (closeWith) => {
    vi.useFakeTimers();
    const advance = vi.fn();
    const { result } = renderHook(() => useGamePresentation(advance));
    act(() =>
      result.current.start([
        {
          type: "burst",
          burst: {
            title: "回答正确",
            xpDelta: 50,
            hasClues: false,
            nextIndex: 1,
            autoContinue: { target: "next", delay: 1500 },
          },
        },
        { type: "advance", index: 1, delay: 1500 },
        { type: "rank", rank },
      ]),
    );
    if (closeWith === "timer") {
      act(() => vi.advanceTimersByTime(1499));
      expect(result.current.burst).not.toBeNull();
      expect(advance).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(1));
    } else {
      const { continueBurst, dismissBurst } = result.current;
      act(closeWith === "button" ? continueBurst : dismissBurst);
    }
    expect(result.current.burst).toBeNull();
    expect(result.current.rank).toEqual(rank);
    act(() => vi.advanceTimersByTime(1500));
    expect(advance).toHaveBeenCalledTimes(closeWith === "dismiss" ? 0 : 1);
    if (closeWith !== "dismiss") expect(advance).toHaveBeenCalledWith(1);
  },
);

it("keeps the original 1500ms auto-next delay and cancels it on navigation", () => {
  vi.useFakeTimers();
  const advance = vi.fn();
  const { result } = renderHook(() => useGamePresentation(advance));
  act(() => result.current.start([{ type: "advance", index: 1, delay: 1500 }]));
  act(() => vi.advanceTimersByTime(1499));
  expect(advance).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(1));
  expect(advance).toHaveBeenCalledWith(1);
  act(() => result.current.start([{ type: "advance", index: 2, delay: 1500 }]));
  act(() => result.current.reset());
  act(() => vi.advanceTimersByTime(1500));
  expect(advance).toHaveBeenCalledTimes(1);
});
it("cancels auto-next when an automatic video is closed early", () => {
  const advance = vi.fn();
  const { result } = renderHook(() => useGamePresentation(advance));
  act(() =>
    result.current.start([
      { type: "clue", clue: video },
      { type: "advance", index: 1, delay: 0 },
    ]),
  );
  expect(result.current.media?.type).toBe("video");
  act(() => result.current.closeMedia());
  expect(result.current.media).toBeNull();
  expect(advance).not.toHaveBeenCalled();
});
it("advances when the automatic video actually ends", () => {
  const advance = vi.fn();
  const { result } = renderHook(() => useGamePresentation(advance));
  act(() =>
    result.current.start([
      { type: "clue", clue: video },
      { type: "advance", index: 1, delay: 0 },
    ]),
  );
  act(() => result.current.videoEnded());
  expect(advance).toHaveBeenCalledWith(1);
  expect(result.current.media).toBeNull();
});
it("preserves final celebration, clue, combination and destination ordering", () => {
  const { result } = renderHook(() => useGamePresentation(vi.fn()));
  const combination = {
    id: "combined",
    qas: "",
    revision: "r1",
    content: "合并线索",
  };
  const destination = {
    href: "/play/a/content/letter",
    target: "internal" as const,
  };
  act(() =>
    result.current.start([
      { type: "completion", variant: "final" },
      { type: "clue", clue: video },
      { type: "combination", clue: combination },
      { type: "destination", destination },
    ]),
  );
  expect(result.current.completion).toBe("final");
  expect(result.current.media).toBeNull();
  act(() => result.current.continueCompletion());
  expect(result.current.media?.type).toBe("video");
  // A final sequence still reveals its destination when the viewer is dismissed.
  act(() => result.current.closeMedia());
  expect(result.current.combination).toEqual(combination);
  expect(result.current.destination).toBeNull();
  act(() => result.current.closeCombination());
  expect(result.current.destination).toEqual(destination);
});
it("waits for the normal last-question clue before multi completion", () => {
  const { result } = renderHook(() => useGamePresentation(vi.fn()));
  act(() =>
    result.current.start([
      { type: "clue", clue: { ...video, kind: "text", content: "文字线索" } },
      { type: "completion", variant: "multi" },
    ]),
  );
  expect(result.current.textClue?.content).toBe("文字线索");
  expect(result.current.completion).toBeNull();
  act(() => result.current.closeText());
  expect(result.current.completion).toBe("multi");
});
it("does not leave an auto-next timer running after unmount", () => {
  vi.useFakeTimers();
  const advance = vi.fn();
  const { result, unmount } = renderHook(() => useGamePresentation(advance));
  act(() => result.current.start([{ type: "advance", index: 1, delay: 1500 }]));
  unmount();
  act(() => vi.advanceTimersByTime(2000));
  expect(advance).not.toHaveBeenCalled();
});

it("invalidates old burst timers and actions when switching questions or unmounting", () => {
  vi.useFakeTimers();
  const advance = vi.fn();
  const { result, unmount } = renderHook(() => useGamePresentation(advance));
  const steps: PresentationStep[] = [
    automaticClueBurst,
    { type: "clue", clue: textClue },
    { type: "advance", index: 1, delay: 0 },
  ];
  act(() => result.current.start(steps));
  const oldAction = result.current.continueBurst;
  act(() => result.current.reset());
  act(() => {
    oldAction();
    vi.advanceTimersByTime(1800);
  });
  expect(result.current.textClue).toBeNull();
  expect(vi.getTimerCount()).toBe(0);

  act(() => result.current.start(steps));
  act(oldAction);
  expect(result.current.burst).not.toBeNull();
  const action = result.current.continueBurst;
  unmount();
  expect(vi.getTimerCount()).toBe(0);
  act(() => {
    action();
    vi.advanceTimersByTime(1800);
  });
  expect(advance).not.toHaveBeenCalled();
});
