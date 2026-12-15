import { sessionFixture } from "../../../e2e/session-preview-fixture";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { EditorPreview } from "./EditorPreview";
import { uiCopy } from "@/config/ui-copy";
import { isLiteraryVariant, letterVariants } from "@/domain/letter/types";
import { makeHomeLetter, makeMinigameConfig } from "@/test/game-fixtures";

vi.mock("lottie-web/build/player/lottie_light_canvas", () => ({
  default: { loadAnimation: vi.fn() },
}));

const originalParent = window.parent;
const parentWindow = { postMessage: vi.fn() };
const message = {
  type: "sitkin:preview:update",
  version: 1,
  channel: "test",
  revision: 1,
  reset: 0,
  theme: "light",
  state: "unread",
  draft: {
    kind: "notification",
    value: {
      title: "安全预览",
      content: "正文",
      popupTitle: "",
      buttonText: "确认",
    },
  },
};
afterEach(() => {
  cleanup();
  Object.defineProperty(window, "parent", {
    configurable: true,
    value: originalParent,
  });
  history.replaceState(null, "", "/");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
function setup() {
  Object.defineProperty(window, "parent", {
    configurable: true,
    value: parentWindow,
  });
  history.replaceState(
    null,
    "",
    "/preview/?parentOrigin=https%3A%2F%2Fvae.sitkin.top&channel=test",
  );
  render(<EditorPreview />);
}
function send(
  data: unknown,
  origin = "https://vae.sitkin.top",
  source: unknown = parentWindow,
) {
  act(() =>
    window.dispatchEvent(
      new MessageEvent("message", { data, origin, source: source as Window }),
    ),
  );
}
it("rejects other origins, windows, channels and stale revisions", () => {
  setup();
  send(message, "https://evil.example");
  send(message, undefined, window);
  send({ ...message, channel: "other" });
  expect(screen.queryByRole("heading", { name: "安全预览" })).toBeNull();
  send(message);
  expect(screen.getByRole("button", { name: /安全预览/ })).toBeInTheDocument();
  send({
    ...message,
    revision: 0,
    draft: {
      ...message.draft,
      value: { ...message.draft.value, title: "过期消息" },
    },
  });
  expect(screen.queryByRole("heading", { name: "过期消息" })).toBeNull();
});
it("recovers from malformed drafts and keeps notification reads in memory", async () => {
  const storage = vi.spyOn(Storage.prototype, "setItem");
  const fetch = vi.spyOn(window, "fetch");
  setup();
  send({ ...message, draft: null });
  expect(screen.getByRole("alert")).toHaveTextContent("配置暂时无法预览");
  send(message);
  act(() => screen.getByRole("button", { name: /安全预览/ }).click());
  await act(async () => screen.getByRole("button", { name: "确认" }).click());
  expect(document.querySelector(".notification-letter")).toHaveAttribute(
    "data-read",
    "true",
  );
  send({
    ...message,
    revision: 2,
    draft: {
      ...message.draft,
      value: { ...message.draft.value, title: "更新通知" },
    },
  });
  expect(screen.getByRole("button", { name: /更新通知/ })).toBeInTheDocument();
  expect(document.querySelector(".notification-letter")).toHaveAttribute(
    "data-read",
    "true",
  );
  expect(fetch).not.toHaveBeenCalled();
  expect(storage).not.toHaveBeenCalled();
});

it("首页信握手、暂停、确认、重播与关闭仅更新模拟状态", async () => {
  const storage = vi.spyOn(Storage.prototype, "setItem");
  const fetch = vi.spyOn(window, "fetch");
  const external = vi.spyOn(window, "open");
  setup();
  expect(parentWindow.postMessage).toHaveBeenCalledWith(
    expect.objectContaining({ kinds: expect.arrayContaining(["home_letter"]) }),
    "https://vae.sitkin.top",
  );
  const value = makeHomeLetter({
    template: "immersive",
    actionUrl: "https://example.test/rewards",
  });
  const draft = {
    ...message,
    state: "queued",
    draft: { kind: "home_letter", value },
  };
  send(draft);
  expect(await screen.findByText("第 1 封，共 3 封")).toHaveClass("sr-only");
  expect(screen.queryByText(/1\s*\/\s*3/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: value.buttonText }));
  expect(screen.getByRole("status")).toHaveTextContent(
    "已模拟跳转至 https://example.test/rewards",
  );
  expect(screen.getByRole("status")).toHaveTextContent("队列剩余 2 封");
  for (const position of [2, 3]) {
    fireEvent.click(screen.getByRole("button", { name: "继续体验下一封" }));
    expect(await screen.findByRole("dialog")).toHaveAccessibleDescription(
      `第 ${position} 封，共 3 封`,
    );
    fireEvent.click(screen.getByRole("button", { name: "关闭首页信" }));
    expect(screen.getByRole("status")).toHaveTextContent(
      position === 2 ? "队列剩余 1 封" : "已完成三封连弹",
    );
  }
  expect(screen.queryByRole("button", { name: "继续体验下一封" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "重新弹出预览" }));
  expect(await screen.findByRole("dialog")).toHaveAccessibleDescription(
    "第 1 封，共 3 封",
  );
  fireEvent.click(await screen.findByRole("button", { name: "关闭首页信" }));
  expect(screen.getByRole("status")).toHaveTextContent("已模拟关闭");
  send({ ...draft, state: "single", revision: 2 });
  expect(await screen.findByRole("dialog")).toBeVisible();
  expect(screen.getByRole("dialog")).not.toHaveAccessibleDescription();
  expect(screen.queryByText(/第 . 封，共 . 封/)).toBeNull();
  send({ ...draft, revision: 3, paused: true });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(external).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
  expect(storage).not.toHaveBeenCalled();
});

it("预览跳过静默等待，强制信可在加载时关闭，隐藏时也会取消下载", async () => {
  const fetcher = vi.fn<typeof fetch>(() => new Promise(() => {}));
  vi.stubGlobal("fetch", fetcher);
  setup();
  const value = makeHomeLetter({
    template: "immersive",
    heroType: "lottie",
    heroUrl: "https://media.example.test/preview-stars.json",
    dismissible: false,
  });
  const draft = {
    ...message,
    state: "queued",
    draft: { kind: "home_letter", value },
  };
  send(draft);
  expect(await screen.findByRole("status")).toHaveTextContent("正在加载动效");
  expect(
    document.querySelector(".home-letter__loading .star-ring-loader"),
  ).not.toBeNull();
  const close = screen.getByRole("button", { name: /跳过等待/ });
  fireEvent.click(close);
  expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
  expect(screen.getByRole("status")).toHaveTextContent("未发送回执");
  fireEvent.click(screen.getByRole("button", { name: "继续体验下一封" }));
  expect(await screen.findByRole("status")).toHaveTextContent("正在加载动效");
  send({ ...draft, revision: 2, paused: true });
  expect(fetcher.mock.calls[1][1]?.signal?.aborted).toBe(true);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(2);
});

const canvas = vi.hoisted(() => ({ formText: vi.fn(), releaseText: vi.fn() }));
vi.mock("@/features/bless/canvas-engine", () => ({
  useBlessCanvas: () => canvas,
}));
function narrativeMessage(kind: "letter" | "bless", variant = "modern") {
  return {
    ...message,
    draft: {
      kind: "narrative",
      value: {
        id: "editor-narrative",
        kind,
        title: "剧情标题",
        payload:
          kind === "letter"
            ? {
                variant,
                coverImageUrl: "https://assets.example/cover.jpg",
                hintText: "开启剧情",
                typingSpeedMs: 20,
                mainAudioUrl: "https://assets.example/music.mp3",
                paragraphs: [
                  {
                    content: "旧文字正在逐字显示，需要在编辑后停止。",
                    delayMs: 0,
                    align: "left",
                  },
                ],
              }
            : {
                phrases: [{ text: "旧祝福", durationMs: 3000 }],
                closingLines: [{ text: "旧谢幕", durationMs: 1000 }],
                mainAudioUrl: "https://assets.example/music.mp3",
              },
      },
    },
  };
}
function mockNarrativeRuntime() {
  vi.useFakeTimers();
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  const pause = vi.fn();
  vi.stubGlobal(
    "Audio",
    class {
      paused = false;
      play = vi.fn(() => Promise.resolve());
      pause = pause;
    },
  );
  return pause;
}
it.each(letterVariants)(
  "resets the %s letter and stops audio/typing on every new revision",
  async (variant) => {
    const pause = mockNarrativeRuntime();
    setup();
    const first = narrativeMessage("letter", variant);
    send(first);
    expect(document.querySelector(".letter-page")).toHaveClass("is-sealed");
    expect(document.querySelector(".letter-page")).toHaveClass(
      `letter-${variant}`,
    );
    if (variant === "editorial" || isLiteraryVariant(variant)) {
      expect(document.querySelector(".letter-cover-image")).toHaveAttribute(
        "src",
        "https://assets.example/cover.jpg",
      );
    }
    await act(async () =>
      screen.getByRole("button", { name: /开启剧情/ }).click(),
    );
    act(() => vi.advanceTimersByTime(100));
    expect(document.querySelector(".letter-page")).toHaveClass("is-open");
    const next = {
      ...first,
      revision: 2,
      draft: {
        ...first.draft,
        value: {
          ...first.draft.value,
          title: "更新剧情",
          payload: {
            ...first.draft.value.payload,
            paragraphs: [{ content: "新文字", delayMs: 0, align: "center" }],
          },
        },
      },
    };
    send(next);
    expect(document.querySelector(".letter-page")).toHaveClass("is-sealed");
    expect(pause).toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(5000));
    expect(document.querySelector(".letter-page")).toHaveClass("is-sealed");
    await act(async () =>
      screen.getByRole("button", { name: /开启剧情/ }).click(),
    );
    act(() => screen.getByRole("button", { name: "显示全文" }).click());
    expect(screen.getByText("新文字")).toBeInTheDocument();
    expect(screen.queryByText(/旧文字/)).toBeNull();
  },
);
it("预览校验七项封面文案，切换信笺和清空草稿后恢复对应默认值", () => {
  mockNarrativeRuntime();
  setup();
  const update = (revision: number, variant: string, coverMeta: unknown) => {
    const { draft } = narrativeMessage("letter", variant);
    send({
      ...message,
      revision,
      draft: {
        ...draft,
        value: {
          ...draft.value,
          payload: { variant, coverMeta, hintText: "", paragraphs: [] },
        },
      },
    });
  };
  update(1, "postmark", { badge: 42 });
  expect(screen.getByRole("alert")).toHaveTextContent("配置暂时无法预览");

  const custom = {
    badge: " 岛屿邮简 ",
    seal: " 𠮷光邮局 ",
    footer: " 松风落款 ",
    lead: " 从山海之间寄来 ",
    route: " 灯塔 · 亲启 ",
    stampCenter: " ISLAND ",
    stampBottom: " 海岛专递 ",
  };
  update(2, "postmark", custom);
  expect(screen.getByRole("button", { name: /拆阅来邮/ })).toBeVisible();
  for (const value of Object.values(custom)) {
    expect(screen.getByText(value.trim()).textContent).toBe(value.trim());
  }
  update(3, "celadon", custom);
  expect(screen.getByRole("button", { name: /轻展青笺/ })).toBeVisible();
  expect(screen.getByText("岛屿邮简")).toBeVisible();
  expect(screen.getByText("𠮷")).toBeVisible();
  expect(screen.getByText("松风落款")).toBeVisible();
  expect(screen.queryByText("ISLAND")).toBeNull();

  update(4, "celadon", { badge: "　", seal: "", footer: "\t" });
  expect(screen.getByText("星海素笺")).toBeVisible();
  expect(screen.getByText("剧")).toBeVisible();
  expect(screen.getByText("青瓷松烟")).toBeVisible();
});

it("returns blessings to the start and cancels the previous audio and sequence", async () => {
  const pause = mockNarrativeRuntime();
  setup();
  const first = narrativeMessage("bless");
  send(first);
  await act(async () =>
    screen.getByRole("button", { name: "剧情标题" }).click(),
  );
  expect(document.querySelector(".bless-start")).toBeNull();
  send({
    ...first,
    revision: 2,
    draft: { ...first.draft, value: { ...first.draft.value, title: "新祝福" } },
  });
  expect(pause).toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "新祝福" })).toBeInTheDocument();
  await act(async () => vi.advanceTimersByTime(10000));
  expect(screen.getByRole("button", { name: "新祝福" })).toBeInTheDocument();
  expect(screen.queryByText("旧谢幕")).toBeNull();
});

it("session edits stop audio and pending presentations while retaining the selected level", async () => {
  vi.useFakeTimers();
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  const pause = vi.fn();
  vi.stubGlobal(
    "Audio",
    class extends EventTarget {
      paused = false;
      play = vi.fn(() => Promise.resolve());
      pause = pause;
    },
  );
  const storage = vi.spyOn(Storage.prototype, "setItem");
  const fetch = vi.spyOn(window, "fetch");
  setup();
  const value = sessionFixture();
  value.assignment.presentation.bgmUrl = "https://assets.example/music.mp3";
  send({ ...message, draft: { kind: "session", value } });
  fireEvent.change(screen.getByRole("combobox", { name: "当前关卡" }), {
    target: { value: "l1" },
  });
  fireEvent.click(screen.getByRole("button", { name: "模拟答对" }));
  expect(screen.getByRole("dialog")).toHaveTextContent("过关线索");
  const previousPauses = pause.mock.calls.length;
  send({ ...message, revision: 2, draft: { kind: "session", value } });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(pause.mock.calls.length).toBeGreaterThan(previousPauses);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(5000);
  });
  expect(screen.getByRole("combobox", { name: "当前关卡" })).toHaveValue("l1");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(storage).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

it("previews earned star letters using local session state without API writes", () => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  const fetch = vi.spyOn(window, "fetch");
  const storage = vi.spyOn(Storage.prototype, "setItem");
  setup();
  const value = sessionFixture();
  send({ ...message, draft: { kind: "session", value } });
  fireEvent.change(screen.getByRole("combobox", { name: "预览阶段" }), {
    target: { value: "completed" },
  });
  fireEvent.click(screen.getByRole("button", { name: "预览星海信笺" }));
  expect(screen.getByRole("heading", { name: "星海信笺" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /剧情线索/ }));
  expect(document.querySelector(".letter-page")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "返回场次预览" }));
  expect(screen.getByRole("heading", { name: "星海信笺" })).toBeInTheDocument();
  expect(fetch).not.toHaveBeenCalled();
  expect(storage).not.toHaveBeenCalled();
});

it("题目预览显示小游戏挑战、冷却和战绩，不载入游戏或写入业务接口", () => {
  const fetch = vi.spyOn(window, "fetch");
  setup();
  const copy = uiCopy.minigame;
  const draft = {
    kind: "question",
    value: {
      id: "mini",
      kind: "minigame",
      title: copy.demoTitle,
      placeholder: "",
      content: [],
      options: [],
      minigame: makeMinigameConfig(),
    },
  };
  send({ ...message, state: "unanswered", draft });
  fireEvent.click(screen.getByRole("button", { name: copy.startChallenge }));
  expect(screen.getByText(copy.previewNotice)).toBeVisible();
  send({ ...message, revision: 2, state: "incorrect", draft });
  expect(screen.getByRole("timer")).toHaveTextContent("00:12");
  expect(
    screen.getByRole("button", { name: copy.cooldown(12) }),
  ).toBeDisabled();
  send({ ...message, revision: 3, state: "completed", draft });
  const card = within(screen.getByRole("article", { name: "第 1 题" }));
  expect(card.getByText(copy.completed)).toBeVisible();
  expect(card.getByRole("heading", { name: copy.previewPassed })).toBeVisible();
  expect(screen.getByRole("button", { name: copy.replay })).toBeEnabled();
  expect(document.querySelector("iframe")).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

it("场次预览可本地模拟小游戏冷却和通关", () => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  const fetch = vi.spyOn(window, "fetch");
  setup();
  const copy = uiCopy.minigame;
  const value = sessionFixture();
  const level = value.assignment.levels[0];
  level.question = {
    ...level.question!,
    kind: "minigame",
    minigame: makeMinigameConfig(),
  };
  level.hasPenalty = true;
  send({ ...message, draft: { kind: "session", value } });
  fireEvent.change(screen.getByRole("combobox", { name: "当前关卡" }), {
    target: { value: "l1" },
  });
  expect(
    screen.getByRole("button", { name: copy.startChallenge }),
  ).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "模拟答错" }));
  expect(
    screen.getByRole("button", { name: copy.cooldown(12) }),
  ).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "模拟答对" }));
  const record = document.querySelector<HTMLElement>(
    ".quest-card .minigame-record",
  );
  expect(record).toBeInTheDocument();
  const result = within(record!);
  expect(result.getByText(copy.completed)).toBeVisible();
  expect(
    result.getByText(copy.previewPassed, { selector: "h2" }),
  ).toBeVisible();
  const [score, duration] = result.getAllByRole("definition", { hidden: true });
  expect(result.getByText(copy.scoreLabel)).toBeVisible();
  expect(result.getByText(copy.durationLabel)).toBeVisible();
  expect(score).toHaveTextContent(
    copy.score(level.question.minigame?.minScore ?? 90),
  );
  expect(duration).toHaveTextContent(copy.duration("18.5"));
  expect(
    document.querySelector(".quest-input-dock .minigame-record"),
  ).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});
