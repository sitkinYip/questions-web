import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { GameApiError, gameApi } from "@/api/game.client";
import { uiCopy } from "@/config/ui-copy";
import type {
  GameAssignment,
  GameClue,
  GamePlayer,
} from "@/api/game.contracts";
import type { Quest } from "@/domain/quest/types";
import { QuestSessionView } from "@/features/quest/QuestSessionView";
import { GamePlayView } from "@/features/game/GamePlayPage";
import { GameContext } from "@/features/game/useGame";
import { ThemeProvider } from "@/components/ui/ThemeProvider";
import { progressKey } from "@/infrastructure/storage/progress.repository";
import { makeMinigameConfig } from "@/test/game-fixtures";

const quest: Quest = {
  id: "step1",
  step: 1,
  revision: "r1",
  kind: "text",
  title: "星辰之门",
  prompt: "看见繁星与海洋",
  content: [{ text: "看见繁星与海洋", imageUrls: [] }],
  options: [],
  acceptedAnswers: ["星辰大海"],
  clues: [],
  penaltyDurationsMs: [],
  autoNext: false,
  isFinal: false,
};
const player: GamePlayer = {
  id: "alice",
  account: "alice",
  displayName: "远航者",
  avatar: "",
  mustChangePassword: false,
  totalXp: 0,
  level: {
    id: "rank1",
    order: 1,
    name: "探索者",
    minTotalXp: 0,
    visualConfig: {},
  },
  nextLevel: null,
};
function assignment(q = quest): GameAssignment {
  return {
    id: "assignment1",
    player: player.id,
    session: "session1",
    status: "active",
    order: 0,
    startsAt: "",
    endsAt: "",
    startedAt: new Date().toISOString(),
    completedAt: "",
    previousAssignment: "",
    title: "测试场次",
    description: "",
    minLevel: 1,
    maxLevel: null,
    completedLevels: 0,
    totalLevels: 1,
    currentIndex: 0,
    presentation: {},
    completionTarget: null,
    serverTime: new Date().toISOString(),
    clues: [],
    levels: [
      {
        id: q.id,
        position: 1,
        xp: 50,
        autoNext: false,
        completedAt: "",
        wrongCount: 0,
        cooldownUntil: "",
        locked: false,
        presentationOverride: {},
        lastAnswer: "",
        question: {
          id: "question1",
          kind: q.kind,
          title: q.title!,
          placeholder: "",
          content: [
            {
              text: q.prompt,
              hint: "",
              imageUrl: "",
              imageUrls: [],
              videoUrl: "",
            },
          ],
          options: q.options.map((option) => ({
            key: option.key,
            text: option.text || "",
            imageUrl: "",
            videoUrl: "",
          })),
        },
      },
    ],
  };
}
function gameClue(overrides: Partial<GameClue> = {}): GameClue {
  const id = overrides.id || "session-clue";
  const source = overrides.source || "session";
  return {
    id,
    source,
    definitionId: id,
    question: "",
    sessionLevel: "step1",
    trigger:
      overrides.trigger ||
      (source === "question" ? "question_completed" : "level_completed"),
    kind: "text",
    position: 0,
    narrative: "",
    autoPlay: false,
    unlockedAt: "2026-08-31T00:00:00Z",
    content: {
      title: id,
      text: `${id} content`,
      url: "",
      imageUrls: [],
      buttonText: "",
    },
    ...overrides,
  };
}
function appendLevel(value: GameAssignment, id: string, title: string) {
  const level = structuredClone(value.levels[0]);
  level.id = id;
  level.position = value.levels.length + 1;
  level.completedAt = "";
  level.lastAnswer = "";
  level.question = {
    ...level.question!,
    id: `question-${id}`,
    title,
  };
  value.levels.push(level);
  value.totalLevels = value.levels.length;
  return level;
}
const clients: QueryClient[] = [];
function renderGame(value = assignment()) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const setPlayer = vi.fn();
  clients.push(client);
  function Harness() {
    const query = useQuery({
      queryKey: ["game", player.id, "assignment", value.id],
      queryFn: async () => value,
      initialData: value,
      staleTime: Infinity,
    });
    return <GamePlayView assignment={query.data} />;
  }
  const view = render(
    <MemoryRouter>
      <ThemeProvider>
        <QueryClientProvider client={client}>
          <GameContext.Provider value={{ player, setPlayer, logout: vi.fn() }}>
            <Harness />
          </GameContext.Provider>
        </QueryClientProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
  return { ...view, client, setPlayer };
}
function renderOriginal(q = quest) {
  return render(
    <MemoryRouter>
      <QuestSessionView
        allQuests={[q]}
        requestedSteps={[1]}
        userId={player.id}
        missingSteps={[]}
      />
    </MemoryRouter>,
  );
}
function cardMarkup() {
  return document.querySelector(".quest-card")!.outerHTML;
}
function legacyCardWithoutInlineFeedback() {
  const card = document
    .querySelector(".quest-card")!
    .cloneNode(true) as Element;
  card.querySelector(".feedback")!.remove();
  return card.outerHTML;
}
function submit(value?: string) {
  if (value !== undefined)
    fireEvent.change(screen.getByPlaceholderText("输入你的答案"), {
      target: { value },
    });
  fireEvent.click(screen.getByRole("button", { name: "提交答案" }));
}

function expectSuccessFeedback(status: HTMLElement, message: string) {
  expect(status).toHaveAttribute("data-tone", "success");
  expect(status).toHaveAttribute("aria-live", "polite");
  expect(status).toHaveAttribute("aria-atomic", "true");
  expect(status.querySelector(".sr-only")).toHaveTextContent(
    uiCopy.answerFeedback.success,
  );
  expect(status.querySelector(".feedback__emblem")).toHaveAttribute(
    "aria-hidden",
    "true",
  );
  expect(status.querySelector(".feedback__content")).toHaveTextContent(message);
  expect(status.querySelector(".feedback__lifeline")).toBeNull();
}

function expectQuestNotice(message: string, durationMs = 3000) {
  const status = screen.getByRole("status");
  expect(status).toHaveClass("quest-notice");
  expect(status).toHaveAttribute("data-tone", "danger");
  expect(status).toHaveAttribute("aria-live", "assertive");
  expect(status).toHaveAttribute("aria-atomic", "true");
  expect(status.querySelector(".sr-only")).toHaveTextContent(
    uiCopy.answerFeedback.danger,
  );
  expect(status.querySelector(".quest-notice__emblem")).toHaveAttribute(
    "aria-hidden",
    "true",
  );
  expect(status.querySelector(".quest-notice__lifeline")).toHaveAttribute(
    "aria-hidden",
    "true",
  );
  expect(status.querySelector(".quest-notice__message")).toHaveTextContent(
    message,
  );
  const capsule = status.querySelector<HTMLElement>(".quest-notice__capsule");
  expect(capsule?.style.getPropertyValue("--quest-notice-duration")).toBe(
    `${durationMs}ms`,
  );
  return capsule;
}

beforeEach(() => {
  window.localStorage.clear();
  vi.spyOn(gameApi, "notifications").mockResolvedValue({ items: [] });
});
afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) client.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function minigameAssignment() {
  const value = assignment({ ...quest, kind: "minigame" });
  value.levels[0].question!.minigame = makeMinigameConfig();
  value.levels[0].hasPenalty = true;
  return value;
}

describe("玩家端小游戏题卡", () => {
  it("签票时切题会中止请求，迟到的票据不会打开弹层", async () => {
    const value = minigameAssignment();
    appendLevel(value, "next", "下一站");
    const time = new Date().toISOString();
    let complete!: (
      result: Awaited<ReturnType<typeof gameApi.startMinigameAttempt>>,
    ) => void;
    const start = vi.spyOn(gameApi, "startMinigameAttempt").mockImplementation(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    renderGame(value);
    fireEvent.click(
      screen.getByRole("button", { name: uiCopy.minigame.startChallenge }),
    );
    expect(
      screen.getByRole("button", { name: uiCopy.minigame.starting }),
    ).toHaveAttribute("aria-busy", "true");
    expect(
      screen.getByRole("button", { name: uiCopy.minigame.starting }),
    ).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(screen.getByRole("button", { name: /02 第 2 题/ }));
    expect(start.mock.calls[0][3]?.aborted).toBe(true);
    await act(async () =>
      complete({
        mode: "play",
        attemptToken: "old",
        startedAt: time,
        expiresAt: time,
        serverTime: time,
      }),
    );
    expect(screen.queryByTitle(uiCopy.minigame.label)).toBeNull();
    expect(screen.getByRole("heading", { name: "下一站" })).toBeVisible();
  });

  it.each([false, true])(
    "双端显示挑战、冷却、锁定、未开放和战绩状态（桌面 %s）",
    async (desktop) => {
      vi.stubGlobal(
        "matchMedia",
        vi.fn((query: string) => ({
          matches: desktop && query === "(min-width: 1100px)",
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        })),
      );
      const copy = uiCopy.minigame;
      const value = minigameAssignment();
      const level = value.levels[0];
      const question = level.question!;
      const config = question.minigame!;
      const { client } = renderGame(structuredClone(value));
      const recordArea = desktop
        ? screen.getByLabelText(uiCopy.desktopQuestCard.contentLabel)
        : screen.getByRole("article", {
            name: uiCopy.questCard.questionNumber(1),
          });
      const dockSelector = desktop
        ? ".desktop-question-column > .quest-inline-dock"
        : ".quest-layout > .quest-input-dock";
      const otherDockSelector = desktop
        ? ".quest-input-dock"
        : ".quest-inline-dock";
      const update = () =>
        act(() =>
          client.setQueryData(
            ["game", player.id, "assignment", value.id],
            structuredClone(value),
          ),
        );
      expect(
        screen
          .getByRole("button", { name: copy.startChallenge })
          .closest(dockSelector),
      ).toBeInTheDocument();
      expect(document.querySelector(otherDockSelector)).toBeNull();
      expect(screen.queryByPlaceholderText("输入你的答案")).toBeNull();
      level.cooldownUntil = new Date(Date.now() + 8000).toISOString();
      update();
      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: /秒后可挑战/ }),
        ).toBeDisabled(),
      );
      expect(screen.getByRole("timer")).toBeInTheDocument();
      level.cooldownUntil = "";
      level.locked = true;
      update();
      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: copy.startChallenge }),
        ).toBeDisabled(),
      );
      level.locked = false;
      value.startsAt = new Date(Date.now() + 60_000).toISOString();
      update();
      await waitFor(() =>
        expect(
          document.querySelector(".availability-notice"),
        ).toBeInTheDocument(),
      );
      expect(
        screen.getByRole("button", { name: copy.startChallenge }),
      ).toBeDisabled();
      value.startsAt = "";
      question.minigame = null;
      update();
      expect(await within(recordArea).findByText(copy.unavailable)).toHaveRole(
        "status",
      );
      expect(
        screen.getByRole("button", { name: copy.startChallenge }),
      ).toBeDisabled();
      expect(document.querySelector(dockSelector)).not.toHaveTextContent(
        copy.unavailable,
      );

      question.minigame = config;
      level.completedAt = new Date().toISOString();
      level.lastSubmissionMeta = {
        outcome: "passed",
        score: 90,
        summary: copy.previewPassed,
        durationMs: 18_500,
        stats: null,
      };
      update();
      const record = within(recordArea);
      expect(await record.findByText(copy.completed)).toBeVisible();
      expect(
        record.getByRole("heading", { name: copy.previewPassed }),
      ).toBeVisible();
      expect(record.getByText(copy.scoreLabel)).toBeVisible();
      expect(record.getByText(copy.durationLabel)).toBeVisible();
      const [score, duration] = record.getAllByRole("definition");
      expect(score).toHaveTextContent(copy.score(90));
      expect(duration).toHaveTextContent(copy.duration("18.5"));
      expect(
        document.querySelector(`${dockSelector} .minigame-record`),
      ).toBeNull();
      // 战绩带必须位于题干正文与配图之前，避免长文案或大图将通关印记挤出首屏
      const recordNode = recordArea.querySelector(".minigame-record");
      const contentNode = recordArea.querySelector(".quest-content");
      expect(recordNode).not.toBeNull();
      expect(contentNode).not.toBeNull();
      expect(
        Boolean(
          recordNode!.compareDocumentPosition(contentNode!) &
          Node.DOCUMENT_POSITION_FOLLOWING,
        ),
      ).toBe(true);
      const replay = screen.getByRole("button", { name: copy.replay });
      const nextName = uiCopy.questAnswerForm.next;
      expect(replay).toBeEnabled();
      expect(replay.closest(dockSelector)).toHaveTextContent(copy.replay);
      expect(screen.queryByRole("button", { name: nextName })).toBeNull();

      const nextLevel = appendLevel(value, "next", "下一站");
      update();
      const next = await screen.findByRole("button", { name: nextName });
      expect(next.closest(dockSelector)).toBe(replay.closest(dockSelector));

      config.allowReplay = false;
      update();
      await waitFor(() => expect(replay).not.toBeInTheDocument());
      expect(next.closest(dockSelector)).toBeInTheDocument();
      expect(next).toBeEnabled();

      nextLevel.question = null;
      update();
      await waitFor(() =>
        expect(document.querySelector(dockSelector)).toBeNull(),
      );
      expect(score).toBeVisible();
      expect(duration).toBeVisible();
    },
  );

  it.each(["pause_host", "keep_host"] as const)(
    "仅按小游戏 BGM 策略暂停并恢复音乐（%s）",
    async (bgmPolicy) => {
      let paused = true;
      const play = vi.fn(function (this: EventTarget) {
        paused = false;
        this.dispatchEvent(new Event("play"));
        return Promise.resolve();
      });
      const pause = vi.fn(function (this: EventTarget) {
        paused = true;
        this.dispatchEvent(new Event("pause"));
      });
      vi.stubGlobal(
        "Audio",
        class extends EventTarget {
          get paused() {
            return paused;
          }
          play = play;
          pause = pause;
        },
      );
      const value = minigameAssignment();
      value.presentation.bgmUrl = "https://assets.example/bgm.mp3";
      value.levels[0].question!.minigame!.bgmPolicy = bgmPolicy;
      const time = new Date().toISOString();
      const start = vi
        .spyOn(gameApi, "startMinigameAttempt")
        .mockResolvedValue({
          mode: "play",
          attemptToken: "ticket",
          startedAt: time,
          expiresAt: time,
          serverTime: time,
        });
      renderGame(value);
      expect(play).toHaveBeenCalledOnce();
      fireEvent.click(
        screen.getByRole("button", { name: uiCopy.minigame.startChallenge }),
      );
      await screen.findByTitle(uiCopy.minigame.label);
      expect(start).toHaveBeenCalledOnce();
      expect(paused).toBe(bgmPolicy === "pause_host");
      fireEvent.click(
        screen.getByRole("button", { name: uiCopy.minigame.exit }),
      );
      fireEvent.click(
        within(
          screen.getByRole("region", { name: uiCopy.minigame.confirmExit }),
        ).getByRole("button", { name: uiCopy.minigame.exit }),
      );
      expect(screen.queryByTitle(uiCopy.minigame.label)).toBeNull();
      expect(paused).toBe(false);
      expect(play).toHaveBeenCalledTimes(bgmPolicy === "pause_host" ? 2 : 1);
    },
  );
});

describe("original question-card presentation parity", () => {
  it("restarts the three-second empty-answer toast without moving focus or attempting an API request", () => {
    vi.useFakeTimers();
    try {
      const answer = vi.spyOn(gameApi, "answer");
      renderGame();
      const input = screen.getByPlaceholderText("输入你的答案");
      input.focus();
      const form = input.closest("form")!;
      fireEvent.submit(form);
      const first = expectQuestNotice("请先输入或选择答案。");

      act(() => vi.advanceTimersByTime(2999));
      expect(first).toBeInTheDocument();
      fireEvent.submit(form);
      expect(first).not.toBeInTheDocument();
      const second = expectQuestNotice("请先输入或选择答案。");
      expect(input).toHaveFocus();
      fireEvent.change(input, { target: { value: "继续作答" } });
      expect(input).toHaveValue("继续作答");
      expect(answer).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(2999));
      expect(second).toBeInTheDocument();
      act(() => vi.advanceTimersByTime(1));

      expect(second).not.toBeInTheDocument();
      expect(input).toHaveFocus();
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([undefined, "", "   "])(
    "announces the original empty-answer message for %s without submitting to the server",
    (value) => {
      const answer = vi.spyOn(gameApi, "answer");
      renderOriginal();
      submit(value);
      expect(cardMarkup()).toMatchSnapshot();
      const original = legacyCardWithoutInlineFeedback();
      cleanup();
      renderGame();
      submit(value);
      expect(cardMarkup()).toBe(original);
      expectQuestNotice("请先输入或选择答案。");
      expect(screen.getByPlaceholderText("输入你的答案")).not.toBeRequired();
      expect(answer).not.toHaveBeenCalled();
    },
  );
  it("keeps the untouched card markup identical", () => {
    renderOriginal();
    const original = cardMarkup();
    expect(original).toMatchSnapshot();
    cleanup();
    renderGame();
    expect(cardMarkup()).toBe(original);
  });
  it("announces the original unselected-choice feedback in a toast", () => {
    const q: Quest = {
      ...quest,
      kind: "choice",
      options: [
        { key: "A", text: "月亮" },
        { key: "B", text: "北极星" },
      ],
    };
    const answer = vi.spyOn(gameApi, "answer");
    renderOriginal(q);
    submit();
    expect(cardMarkup()).toMatchSnapshot();
    const original = legacyCardWithoutInlineFeedback();
    cleanup();
    renderGame(assignment(q));
    submit();
    expect(cardMarkup()).toBe(original);
    expectQuestNotice("请先输入或选择答案。");
    expect(answer).not.toHaveBeenCalled();
  });
  it("renders the original incorrect-answer state after the server rejects an answer", async () => {
    renderOriginal();
    submit("错误");
    expect(cardMarkup()).toMatchSnapshot();
    const original = legacyCardWithoutInlineFeedback();
    cleanup();
    const value = assignment();
    const rejected = structuredClone(value);
    rejected.levels[0].wrongCount = 1;
    rejected.levels[0].lastAnswer = "错误";
    vi.spyOn(gameApi, "answer").mockResolvedValue({
      result: "incorrect",
      assignment: rejected,
      player,
      xpDelta: 0,
      rewardIds: [],
    });
    renderGame(value);
    submit("错误");
    await screen.findByText("答案不正确，可以继续尝试。");
    expectQuestNotice("答案不正确，可以继续尝试。");
    expect(cardMarkup()).toBe(original);
  });
  it("renders the original completed state only after server settlement", async () => {
    renderOriginal();
    submit("星辰大海");
    const original = cardMarkup();
    expect(original).toMatchSnapshot();
    cleanup();
    const value = assignment(),
      completed = structuredClone(value);
    completed.status = "completed";
    completed.completedLevels = 1;
    completed.levels[0].completedAt = new Date().toISOString();
    completed.levels[0].lastAnswer = "星辰大海";
    vi.spyOn(gameApi, "answer").mockResolvedValue({
      result: "correct",
      assignment: completed,
      player,
      xpDelta: 50,
      rewardIds: [],
    });
    renderGame(value);
    submit("星辰大海");
    expectSuccessFeedback(
      await within(screen.getByRole("article", { name: "第 1 题" })).findByRole(
        "status",
      ),
      "全部题目已经完成。",
    );
    expect(cardMarkup()).toBe(original);
  });
  it("does not invent completion feedback when revisiting a completed question", () => {
    window.localStorage.setItem(
      progressKey(quest, player.id),
      JSON.stringify({
        version: 1,
        attempt: {
          questId: quest.id,
          status: "completed",
          input: "星辰大海",
          wrongCount: 0,
          penaltyEndsAt: null,
          completedAt: Date.now(),
        },
      }),
    );
    renderOriginal();
    const original = cardMarkup();
    expect(original).toMatchSnapshot();
    cleanup();
    const value = assignment();
    value.status = "completed";
    value.completedLevels = 1;
    value.levels[0].completedAt = new Date().toISOString();
    value.levels[0].lastAnswer = "星辰大海";
    renderGame(value);
    expect(cardMarkup()).toBe(original);
  });
  it("shows a 4.2-second dismissible toast for a definitive submission error", async () => {
    const message = "此题现在不接受作答。";
    vi.spyOn(gameApi, "answer").mockRejectedValue(
      new GameApiError("INVALID_ANSWER", message, 422),
    );
    renderGame();
    submit("星辰大海");
    await screen.findByText(message);
    const capsule = expectQuestNotice(message, 4200);
    expect(document.querySelector(".game-error")).toBeNull();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "提交答案" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "关闭答题提示" }));
    expect(capsule).not.toBeInTheDocument();
    await act(async () => {});
  });

  it.each([
    { locked: false, tone: "neutral", message: "距离再次尝试还有 00:45" },
    { locked: true, tone: "danger", message: "此题已永久锁定" },
  ])(
    "renders $message at the top of the question card as a timer",
    ({ locked, tone, message }) => {
      const value = assignment();
      value.levels[0].locked = locked;
      value.levels[0].cooldownUntil = new Date(
        Date.parse(value.serverTime) + 45_000,
      ).toISOString();
      renderGame(value);

      const card = screen.getByRole("article", { name: "第 1 题" });
      const timer = within(card).getByRole("timer");
      expect(card).toHaveAttribute(
        "data-lock-state",
        locked ? "locked" : "cooldown",
      );
      expect(timer.previousElementSibling).toHaveClass("quest-meta");
      expect(timer.nextElementSibling).toBe(
        within(card).getByRole("heading", { level: 1 }),
      );
      expect(timer).toHaveAttribute("data-tone", tone);
      expect(timer).toHaveTextContent(message);
      expect(timer.querySelector(".feedback__emblem")).toHaveAttribute(
        "aria-hidden",
        "true",
      );
      expect(screen.getByRole("button", { name: "提交答案" })).toBeDisabled();
    },
  );

  it.each([false, true])(
    "mirrors the live penalty only after scrolling above the reading viewport (desktop %s)",
    (desktop) => {
      vi.stubGlobal(
        "matchMedia",
        vi.fn((query: string) => ({
          matches: desktop && query === "(min-width: 1100px)",
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        })),
      );
      let notify!: IntersectionObserverCallback;
      let root: IntersectionObserverInit["root"];
      const observe = vi.fn();
      const disconnect = vi.fn();
      vi.stubGlobal(
        "IntersectionObserver",
        class {
          constructor(
            callback: IntersectionObserverCallback,
            options: IntersectionObserverInit,
          ) {
            notify = callback;
            root = options.root;
          }
          observe = observe;
          disconnect = disconnect;
        },
      );

      const value = assignment();
      value.levels[0].locked = desktop;
      value.levels[0].cooldownUntil = new Date(
        Date.parse(value.serverTime) + 45_000,
      ).toISOString();
      const { unmount } = renderGame(value);
      const timer = screen.getByRole("timer");
      expect(observe).toHaveBeenCalledWith(timer);
      expect(root).toBe(desktop ? timer.parentElement : null);
      const findCapsule = () =>
        screen.queryByRole("button", { name: /返回题卡顶部/ });
      const reportVisibility = (bottom: number, isIntersecting: boolean) => {
        act(() =>
          notify(
            [
              {
                isIntersecting,
                boundingClientRect: new DOMRect(0, bottom - 44, 200, 44),
                rootBounds: new DOMRect(0, 90, 340, 610),
              } as IntersectionObserverEntry,
            ],
            {} as IntersectionObserver,
          ),
        );
      };

      reportVisibility(880, false);
      expect(findCapsule()).not.toBeInTheDocument();
      reportVisibility(200, true);
      expect(findCapsule()).not.toBeInTheDocument();
      reportVisibility(70, false);
      expect(findCapsule()).toHaveTextContent(timer.textContent!);
      expect(findCapsule()).toHaveAttribute(
        "data-lock-state",
        desktop ? "locked" : "cooldown",
      );
      reportVisibility(200, true);
      expect(findCapsule()).not.toBeInTheDocument();
      unmount();
      expect(disconnect).toHaveBeenCalledOnce();
    },
  );

  it.each([
    { field: "startsAt", offset: 60_000, message: /开放时间/ },
    { field: "endsAt", offset: -60_000, message: /已于 .+ 结束/ },
  ] as const)(
    "renders the $field time window as a status",
    ({ field, offset, message }) => {
      const value = assignment();
      value[field] = new Date(
        Date.parse(value.serverTime) + offset,
      ).toISOString();
      renderGame(value);

      const status = within(
        screen.getByRole("article", { name: "第 1 题" }),
      ).getByRole("status");
      expect(status).toHaveClass("availability-notice");
      expect(status).toHaveTextContent(message);
      expect(status.querySelector(".feedback__emblem")).toHaveAttribute(
        "aria-hidden",
        "true",
      );
      expect(screen.getByRole("button", { name: "提交答案" })).toBeDisabled();
    },
  );
});

it("keeps a formerly untitled question untitled even when the catalog has an internal name", () => {
  const q = { ...quest, title: undefined };
  renderOriginal(q);
  const original = cardMarkup();
  cleanup();
  const value = assignment(q);
  value.levels[0].question!.title = "后台题库名称";
  value.levels[0].presentationOverride.hideTitle = true;
  renderGame(value);
  expect(cardMarkup()).toBe(original);
  expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
});
it("allows a later question to explicitly omit the session background", () => {
  const value = assignment();
  value.presentation.backgroundUrl = "https://assets.example/first.jpg";
  value.levels[0].presentationOverride.backgroundMode = "none";
  renderGame(value);
  expect(document.querySelector(".quest-background")).toBeNull();
});
it.each(["cooldown", "locked"])(
  "preserves the original %s choice presentation",
  (kind) => {
    const q: Quest = {
      ...quest,
      kind: "choice",
      options: [
        { key: "A", text: "月亮" },
        { key: "B", text: "北极星" },
      ],
    };
    const end = Date.now() + 180000;
    window.localStorage.setItem(
      progressKey(q, player.id),
      JSON.stringify({
        version: 1,
        attempt: {
          questId: q.id,
          status: "penalized",
          input: "A",
          wrongCount: 1,
          penaltyEndsAt: kind === "locked" ? -1 : end,
          completedAt: null,
        },
      }),
    );
    renderOriginal(q);
    const original = cardMarkup();
    cleanup();
    const value = assignment(q);
    Object.assign(value.levels[0], {
      wrongCount: 1,
      lastAnswer: "A",
      locked: kind === "locked",
      cooldownUntil: kind === "cooldown" ? new Date(end).toISOString() : "",
    });
    renderGame(value);
    expect(cardMarkup()).toBe(original);
  },
);

it("offers a home route when an assigned session has expired", () => {
  const value = assignment();
  value.status = "assigned";
  value.startedAt = "";
  value.endsAt = "2020-01-01T00:00:00.000Z";
  value.serverTime = "2026-09-01T00:00:00.000Z";

  renderGame(value);

  expect(screen.getByRole("status")).toHaveTextContent(
    uiCopy.assignmentBrief.revokedHint,
  );
  expect(screen.getByRole("link", { name: "回到首页" })).toHaveAttribute(
    "href",
    "/",
  );
});

describe("session and question clue integration", () => {
  it("keeps an important narrative from a previous level visible on mobile", () => {
    const value = assignment();
    value.levels[0].completedAt = "2026-08-31T00:00:00Z";
    value.completedLevels = 1;
    appendLevel(value, "step2", "第二道题");
    value.currentIndex = 1;
    value.clues = [
      gameClue({
        id: "previous-letter",
        kind: "letter",
        narrative: "letter-content",
        sessionLevel: "step1",
        content: {
          ...gameClue().content,
          title: "上一题解锁的来信",
          text: "这封信不能因为自动进入下一题而消失。",
        },
      }),
    ];

    renderGame(value);
    const beacon = screen.getByRole("link", {
      name: /一封来信等待开启：上一题解锁的来信/,
    });
    expect(beacon).toHaveClass("narrative-attention-beacon");
    expect(beacon).toHaveAttribute("data-attention", "true");

    fireEvent.click(beacon);
    expect(
      screen.queryByRole("link", {
        name: /一封来信等待开启：上一题解锁的来信/,
      }),
    ).not.toBeInTheDocument();
  });

  it.each([
    ["letter", "故事来信", "一封来信等待开启"],
    ["bless", "星辉祝福", "一份祝福正在回响"],
  ] as const)(
    "keeps a newly unlocked %s highlighted until its narrative is opened",
    (kind, title, attentionCopy) => {
      const value = assignment();
      value.status = "completed";
      value.completedLevels = 1;
      value.levels[0].completedAt = "2026-08-31T00:00:00Z";
      value.clues = [
        gameClue({
          id: `${kind}-narrative`,
          kind,
          narrative: `${kind}-content`,
          content: {
            ...gameClue().content,
            title,
            text: "重要叙事已经解锁。",
          },
        }),
      ];

      const { unmount } = renderGame(value);
      const launcher = screen.getByRole("link", { name: new RegExp(title) });
      expect(launcher).toHaveAttribute("data-attention", "true");
      expect(launcher).toHaveTextContent(attentionCopy);

      fireEvent.click(launcher);
      expect(launcher).not.toHaveAttribute("data-attention");

      unmount();
      renderGame(value);
      expect(
        screen.getByRole("link", { name: new RegExp(title) }),
      ).not.toHaveAttribute("data-attention");
    },
  );

  it.each([
    {
      clueAutoPlay: true,
      effectAutoPlay: false,
      expected: "not.toBeInTheDocument",
    },
    {
      clueAutoPlay: false,
      effectAutoPlay: true,
      expected: "toBeInTheDocument",
    },
  ] as const)(
    "uses the start-time autoplay snapshot ($effectAutoPlay), not the mutable clue value ($clueAutoPlay)",
    async ({ clueAutoPlay, effectAutoPlay, expected }) => {
      const value = assignment();
      value.status = "assigned";
      value.startedAt = "";
      const entered = structuredClone(value);
      entered.status = "active";
      entered.startedAt = "2026-08-31T00:00:00Z";
      const clue = gameClue({
        id: "start-snapshot-clue",
        trigger: "start",
        sessionLevel: "",
        autoPlay: clueAutoPlay,
        content: {
          ...gameClue().content,
          title: "进入场次行为快照",
          text: "后台更新不应改变这次进入场次的演出。",
        },
      });
      entered.clues = [clue];
      entered.transitionEffects = [
        { type: "clue", clueId: clue.id, autoPlay: effectAutoPlay },
      ];
      const start = vi.spyOn(gameApi, "start").mockResolvedValue(entered);

      renderGame(value);
      fireEvent.click(screen.getByRole("button", { name: /开始本场冒险/ }));
      await waitFor(() => expect(start).toHaveBeenCalledOnce());
      const dialog = screen.queryByRole("dialog", {
        name: "进入场次行为快照",
      });
      if (expected === "toBeInTheDocument") expect(dialog).toBeInTheDocument();
      else expect(dialog).not.toBeInTheDocument();
    },
  );

  it("renders session clues before common question clues", () => {
    const value = assignment();
    value.levels[0].completedAt = "2026-08-31T00:00:00Z";
    value.completedLevels = 1;
    value.clues = [
      gameClue({
        id: "common-first-position",
        source: "question",
        definitionId: "common-first-position",
        question: "question1",
        position: 0,
        content: {
          ...gameClue().content,
          title: "通用线索",
          text: "通用线索正文",
        },
      }),
      gameClue({
        id: "session-later-position",
        position: 9,
        content: {
          ...gameClue().content,
          title: "场次线索",
          text: "场次线索正文",
        },
      }),
    ];

    renderGame(value);
    const panel = screen.getByRole("region", { name: "通关线索" });
    const cards = within(panel).getAllByRole("button");
    expect(cards.map((card) => card.textContent)).toEqual([
      expect.stringContaining("场次线索"),
      expect.stringContaining("通用线索"),
    ]);
  });

  it("quietly reveals a common clue added after the level was completed", async () => {
    const value = assignment();
    value.status = "completed";
    value.completedLevels = 1;
    value.levels[0].completedAt = "2026-08-31T00:00:00Z";
    const { client } = renderGame(value);
    const refreshed = structuredClone(value);
    refreshed.clues = [
      gameClue({
        id: "late-common",
        source: "question",
        definitionId: "late-common",
        question: "question1",
        autoPlay: true,
        content: {
          ...gameClue().content,
          title: "后来补充的通用线索",
          text: "只展示，不重播动作。",
        },
      }),
    ];

    act(() => {
      client.setQueryData(
        ["game", player.id, "assignment", value.id],
        refreshed,
      );
    });

    expect(await screen.findByText("后来补充的通用线索")).toBeInTheDocument();
    expect(
      screen.queryByRole("dialog", { name: "后来补充的通用线索" }),
    ).not.toBeInTheDocument();
  });

  it("shows a common clue only on its concrete session level on mobile", () => {
    const value = assignment();
    appendLevel(value, "step2", "第二道题");
    value.completedLevels = 2;
    value.levels.forEach((level) => {
      level.completedAt = "2026-08-31T00:00:00Z";
    });
    value.clues = [
      gameClue({
        id: "first-common",
        source: "question",
        definitionId: "first-common",
        question: "question1",
        sessionLevel: "step1",
        content: {
          ...gameClue().content,
          title: "第一题通用线索",
        },
      }),
      gameClue({
        id: "second-common",
        source: "question",
        definitionId: "second-common",
        question: "question-step2",
        sessionLevel: "step2",
        content: {
          ...gameClue().content,
          title: "第二题通用线索",
        },
      }),
    ];

    renderGame(value);
    expect(screen.getByText("第一题通用线索")).toBeInTheDocument();
    expect(screen.queryByText("第二题通用线索")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /02/ }));
    expect(screen.getByText("第二题通用线索")).toBeInTheDocument();
    expect(screen.queryByText("第一题通用线索")).not.toBeInTheDocument();
  });

  it.each([undefined, []] as const)(
    "does not autoplay a late clue from another answered level with effects %o",
    async (effects) => {
      const value = assignment();
      value.levels[0].completedAt = "2026-08-31T00:00:00Z";
      value.completedLevels = 1;
      appendLevel(value, "step2", "正在回答的第二题");
      appendLevel(value, "step3", "尚未回答的第三题");
      value.currentIndex = 1;
      const settled = structuredClone(value);
      settled.levels[1].completedAt = "2026-08-31T00:01:00Z";
      settled.completedLevels = 2;
      settled.currentIndex = 2;
      settled.clues = [
        gameClue({
          id: "late-first-level-clue",
          source: "question",
          definitionId: "late-first-level-clue",
          question: "question1",
          sessionLevel: "step1",
          autoPlay: true,
          content: {
            ...gameClue().content,
            title: "第一题迟到的线索",
          },
        }),
      ];
      vi.spyOn(gameApi, "answer").mockResolvedValue({
        result: "correct",
        assignment: settled,
        player,
        xpDelta: 50,
        rewardIds: [],
        effects: effects === undefined ? undefined : [...effects],
      });

      renderGame(value);
      submit("星辰大海");
      await waitFor(() =>
        expect(
          within(screen.getByRole("article", { name: "第 2 题" })).getByRole(
            "status",
          ),
        ).toHaveTextContent("回答正确，当前题目已完成。"),
      );
      expect(
        screen.queryByRole("dialog", { name: "第一题迟到的线索" }),
      ).not.toBeInTheDocument();
    },
  );

  it("uses explicit effects and the settled auto-next config", async () => {
    const value = assignment();
    appendLevel(value, "step2", "下一道题");
    value.levels[0].autoNext = false;
    const settled = structuredClone(value);
    settled.levels[0].completedAt = "2026-08-31T00:01:00Z";
    settled.levels[0].autoNext = true;
    settled.completedLevels = 1;
    settled.currentIndex = 1;
    const common = gameClue({
      id: "current-common",
      source: "question",
      definitionId: "current-common",
      question: "question1",
      autoPlay: true,
      content: {
        ...gameClue().content,
        title: "本题即时线索",
        text: "关闭后按服务端最新配置前进。",
      },
    });
    settled.clues = [common];
    vi.spyOn(gameApi, "answer").mockResolvedValue({
      result: "correct",
      assignment: settled,
      player,
      xpDelta: 50,
      rewardIds: [],
      effects: [{ type: "clue", clueId: common.id }],
    });

    renderGame(value);
    submit("星辰大海");
    const burst = await screen.findByRole("dialog", { name: "回答正确" });
    expect(burst).toHaveAccessibleDescription("即将播放线索");
    expect(
      screen.queryByRole("dialog", { name: "本题即时线索" }),
    ).not.toBeInTheDocument();
    fireEvent.click(within(burst).getByRole("button", { name: "继续" }));
    expect(
      await screen.findByRole("dialog", { name: "本题即时线索" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "关闭线索" }));
    expect(
      await screen.findByRole("heading", { name: "下一道题" }),
    ).toBeInTheDocument();
  });

  it("leaves a late answer receipt to the query cache after leaving the route", async () => {
    const value = assignment();
    const settled = structuredClone(value);
    settled.status = "completed";
    settled.completedLevels = 1;
    settled.levels[0].completedAt = settled.serverTime;
    settled.clues = [gameClue({ autoPlay: true })];
    let finish!: (receipt: Awaited<ReturnType<typeof gameApi.answer>>) => void;
    const answer = vi.spyOn(gameApi, "answer").mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const { client, setPlayer, unmount } = renderGame(value);
    const invalidate = vi.spyOn(client, "invalidateQueries");
    submit("星辰大海");
    await waitFor(() => expect(answer).toHaveBeenCalledOnce());

    unmount();
    await act(async () =>
      finish({
        result: "correct",
        assignment: settled,
        player: { ...player, totalXp: 50 },
        xpDelta: 50,
        rewardIds: [],
      }),
    );
    expect(setPlayer).not.toHaveBeenCalled();
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ["game", player.id, "assignment", value.id],
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it.each([
    {
      clueAutoPlay: true,
      effectAutoPlay: false,
      expected: "not.toBeInTheDocument",
    },
    {
      clueAutoPlay: false,
      effectAutoPlay: true,
      expected: "toBeInTheDocument",
    },
  ] as const)(
    "uses the answer-time autoplay snapshot ($effectAutoPlay), not the mutable clue value ($clueAutoPlay)",
    async ({ clueAutoPlay, effectAutoPlay, expected }) => {
      const value = assignment();
      appendLevel(value, "step2", "下一道题");
      const settled = structuredClone(value);
      settled.levels[0].completedAt = "2026-08-31T00:01:00Z";
      settled.completedLevels = 1;
      settled.currentIndex = 1;
      const common = gameClue({
        id: "snapshot-common",
        source: "question",
        definitionId: "snapshot-common",
        question: "question1",
        autoPlay: clueAutoPlay,
        content: {
          ...gameClue().content,
          title: "答题时行为快照",
          text: "更新发生在答题之后时，不应改变这次演出。",
        },
      });
      settled.clues = [common];
      vi.spyOn(gameApi, "answer").mockResolvedValue({
        result: "correct",
        assignment: settled,
        player,
        xpDelta: 50,
        rewardIds: [],
        effects: [
          {
            type: "clue",
            clueId: common.id,
            autoPlay: effectAutoPlay,
          },
        ],
      });

      renderGame(value);
      submit("星辰大海");
      await waitFor(() =>
        expect(
          within(screen.getByRole("article", { name: "第 1 题" })).getByRole(
            "status",
          ),
        ).toHaveTextContent("回答正确，当前题目已完成。"),
      );
      const burst = screen.getByRole("dialog", { name: "回答正确" });
      expect(burst).toHaveAccessibleDescription(
        effectAutoPlay ? "即将播放线索" : "",
      );
      fireEvent.keyDown(window, { key: "Escape" });
      const dialog = screen.queryByRole("dialog", {
        name: "答题时行为快照",
      });
      if (expected === "toBeInTheDocument") expect(dialog).toBeInTheDocument();
      else expect(dialog).not.toBeInTheDocument();
    },
  );

  it.each(["incorrect", "already_completed"] as const)(
    "does not run common-clue effects for a %s answer response",
    async (result) => {
      const value = assignment();
      const settled = structuredClone(value);
      const common = gameClue({
        id: `${result}-common`,
        source: "question",
        definitionId: `${result}-common`,
        question: "question1",
        autoPlay: true,
        content: {
          ...gameClue().content,
          title: `${result} 不应播放`,
        },
      });
      settled.clues = [common];
      if (result === "incorrect") settled.levels[0].wrongCount = 1;
      else {
        settled.status = "completed";
        settled.completedLevels = 1;
        settled.levels[0].completedAt = "2026-08-31T00:01:00Z";
      }
      const answer = vi.spyOn(gameApi, "answer").mockResolvedValue({
        result,
        assignment: settled,
        player,
        xpDelta: 0,
        rewardIds: [],
        effects: [{ type: "clue", clueId: common.id }],
      });

      renderGame(value);
      submit("星辰大海");
      await waitFor(() => expect(answer).toHaveBeenCalledOnce());
      expect(
        screen.queryByRole("dialog", { name: `${result} 不应播放` }),
      ).not.toBeInTheDocument();
    },
  );

  it("opens question hints from the top-right lightbulb sheet on mobile without duplicate inline hint controls", () => {
    const value = assignment();
    value.levels[0].question!.content[0].hint = "抬头看穹顶开启的刻痕。";
    renderGame(value);

    // 移动端不保留重复的内联查看提示折叠块
    expect(document.querySelector(".quest-hint")).toBeNull();
    const trigger = screen.getByRole("button", { name: "查看提示" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "查看提示" });
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveTextContent("抬头看穹顶开启的刻痕。");

    fireEvent.click(screen.getByRole("button", { name: "关闭查看提示" }));
    expect(
      screen.queryByRole("dialog", { name: "查看提示" }),
    ).not.toBeInTheDocument();
  });
});
