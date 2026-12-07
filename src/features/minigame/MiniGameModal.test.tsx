import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gameApi, GameApiError } from "@/api/game.client";
import type { GameAnswerResult } from "@/api/game.contracts";
import { ThemeContext } from "@/components/ui/theme-context";
import { uiCopy } from "@/config/ui-copy";
import {
  makeAssignment,
  makeMinigameConfig,
  makePlayer,
} from "@/test/game-fixtures";
import { MiniGameModal } from "./MiniGameModal";
import { JSAPI_METHODS } from "./jsapi/types";
import type { HostMessage } from "./protocol";
import type { MinigameSession } from "./useMinigameBridge";

const copy = uiCopy.minigame;
const origin = "https://games.sitkin.top";
class TestPort {
  readonly sent: HostMessage[] = [];
  onmessage?: (event: { data: unknown }) => void;
  close = vi.fn();
  start = vi.fn();
  postMessage(message: HostMessage) {
    this.sent.push(message);
  }
  receive(data: unknown) {
    this.onmessage?.({ data });
  }
}
const ports: TestPort[] = [];
class TestChannel {
  port1 = new TestPort();
  port2 = new TestPort();
  constructor() {
    ports.push(this.port1);
  }
}

function makeSession(mode: "play" | "replay" = "play"): MinigameSession {
  const shared = {
    assignmentId: "assignment",
    levelId: "level",
    config: makeMinigameConfig(),
    hasPenalty: true,
    state: {
      serverTime: new Date().toISOString(),
      wrongCount: 0,
      cooldownUntil: null,
      locked: false,
    },
    timeOffset: 0,
  };
  return mode === "replay"
    ? { ...shared, mode, attemptToken: null }
    : { ...shared, mode, attemptToken: "ticket-1" };
}

function setViewport(width: number, height: number, event = "resize") {
  vi.stubGlobal("innerWidth", width);
  vi.stubGlobal("innerHeight", height);
  fireEvent(window, new Event(event));
}

function result(
  result: GameAnswerResult["result"],
  cooldownUntil = "",
  locked = false,
): GameAnswerResult {
  return {
    result,
    xpDelta: result === "correct" ? 50 : 0,
    rewardIds: [],
    player: makePlayer(),
    nextAttemptToken: result === "incorrect" ? "ticket-2" : null,
    assignment: {
      ...makeAssignment(),
      currentIndex: 0,
      presentation: {},
      completionTarget: null,
      serverTime: new Date().toISOString(),
      clues: [],
      levels: [
        {
          id: "level",
          position: 1,
          xp: 50,
          completedAt: "",
          lastAnswer: "",
          presentationOverride: {},
          autoNext: false,
          question: null,
          wrongCount: 1,
          cooldownUntil,
          locked,
        },
      ],
    },
  };
}

function setup(session = makeSession()) {
  const props = {
    onClose: vi.fn(),
    onSettled: vi.fn(),
    onRequestError: vi.fn(),
  };
  const tree = (
    value: MinigameSession | null,
    muted = false,
    resolvedTheme: "dark" | "light" = "dark",
    playerId = "one",
  ) => (
    <ThemeContext.Provider
      value={{
        resolvedTheme,
        preference: resolvedTheme,
        setPreference: vi.fn(),
      }}
    >
      <MiniGameModal key={playerId} {...props} session={value} muted={muted} />
    </ThemeContext.Provider>
  );
  const view = render(tree(session));
  const frame = screen.getByTitle<HTMLIFrameElement>(copy.label);
  const connect = vi
    .spyOn(frame.contentWindow!, "postMessage")
    .mockImplementation(() => {});
  const boot = (
    source: Window | null = frame.contentWindow,
    gameOrigin = origin,
  ) => {
    act(() =>
      window.dispatchEvent(
        new MessageEvent("message", {
          source,
          origin: gameOrigin,
          data: { type: "starward:boot", protocolVersion: 1 },
        }),
      ),
    );
  };
  return {
    frame,
    connect,
    boot,
    ...props,
    rerender: (...args: Parameters<typeof tree>) =>
      view.rerender(tree(...args)),
  };
}

function ready(port: TestPort, inGameCooldown: boolean, customExit?: boolean) {
  act(() =>
    port.receive({
      type: "game:ready",
      payload: {
        capabilities: {
          inGameCooldown,
          inGameRetry: true,
          ...(customExit === undefined ? {} : { customExit }),
        },
      },
    }),
  );
}

async function callJsapi(
  port: TestPort,
  requestId: string,
  params?: Record<string, unknown>,
  method: string = JSAPI_METHODS.UI_REQUEST_EXIT,
) {
  await act(async () =>
    port.receive({
      type: "game:jsapi",
      requestId,
      payload: { method, params },
    }),
  );
  return port.sent.at(-1);
}
async function submit(
  port: TestPort,
  requestId: string,
  outcome: "passed" | "failed",
) {
  await act(async () =>
    port.receive({ type: "game:submit", requestId, payload: { outcome } }),
  );
}

describe("小游戏全屏宿主", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("MessageChannel", TestChannel);
    ports.length = 0;
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("在移动竖屏显示横屏提示，旋转后隐藏，返回竖屏时恢复", () => {
    vi.stubGlobal("matchMedia", undefined);
    setViewport(390, 844);
    const session = makeSession();
    session.config.orientation = "landscape";
    const { frame, boot } = setup(session);
    boot();
    ready(ports[0], true);
    expect(screen.getByRole("status")).toHaveTextContent(copy.landscapeHint);
    expect(frame).not.toHaveAttribute("inert");
    expect(screen.getByRole("button", { name: copy.exit })).toBeEnabled();

    setViewport(844, 390, "orientationchange");
    expect(screen.queryByText(copy.landscapeHint)).toBeNull();
    setViewport(390, 844);
    expect(screen.getByRole("status")).toHaveTextContent(copy.landscapeHint);
  });

  it("关闭横屏提示只影响当前小游戏会话", () => {
    setViewport(390, 844);
    const session = makeSession();
    session.config.orientation = "landscape";
    const { onClose, rerender } = setup(session);
    fireEvent.click(
      screen.getByRole("button", { name: copy.dismissLandscapeHint }),
    );
    expect(screen.queryByText(copy.landscapeHint)).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    setViewport(844, 390);
    setViewport(390, 844);
    rerender(session, true, "light");
    expect(screen.queryByText(copy.landscapeHint)).toBeNull();

    rerender({ ...session });
    expect(screen.getByText(copy.landscapeHint)).toBeVisible();
  });

  it.each([
    { width: 1100, height: 1300, orientation: "landscape" },
    { width: 390, height: 390, orientation: "landscape" },
    { width: 390, height: 844, orientation: "any" },
    { width: 390, height: 844, orientation: "portrait" },
  ] as const)(
    "视口或游戏方向不需要横屏提示 %o",
    ({ width, height, orientation }) => {
      setViewport(width, height);
      const session = makeSession();
      session.config.orientation = orientation;
      setup(session);
      expect(screen.queryByText(copy.landscapeHint)).toBeNull();
    },
  );

  it("校验 boot 来源、选定首个有效端口并更新游戏上下文", () => {
    const motion = Object.assign(new EventTarget(), { matches: false });
    vi.stubGlobal("matchMedia", () => motion);
    const session = makeSession();
    const { frame, boot, connect, rerender } = setup(session);
    expect(frame).toHaveAttribute(
      "sandbox",
      "allow-scripts allow-same-origin allow-pointer-lock",
    );
    boot(window);
    boot(frame.contentWindow, "https://other.test");
    expect(ports).toHaveLength(0);
    boot();
    fireEvent.load(frame);
    expect(ports).toHaveLength(2);
    expect(connect).toHaveBeenNthCalledWith(
      1,
      {
        type: "starward:connect",
        protocolVersion: 1,
        sessionId: expect.any(String),
      },
      origin,
      expect.any(Array),
    );
    expect(ports[0].sent[0]).toMatchObject({
      type: "host:init",
      payload: {
        mode: "play",
        theme: "dark",
        muted: false,
        config: { stars: 3 },
        rules: { judgeMode: "score", minScore: 80, hasPenalty: true },
        state: { cooldownUntil: null },
        jsapi: { version: 1, methods: ["ui.requestExit"] },
      },
    });
    expect(ports[0].sent[0]).not.toHaveProperty("payload.attemptToken");
    act(() => ports[0].receive({ type: "game:ready" }));
    expect(screen.getByText(copy.loading)).toBeVisible();
    ready(ports[1], false);
    expect(ports[0].close).toHaveBeenCalledOnce();
    expect(screen.queryByText(copy.loading)).toBeNull();
    rerender(session, true, "light");
    expect(ports[1].sent.at(-1)).toMatchObject({
      type: "host:contextUpdate",
      payload: { theme: "light", muted: true },
    });
    expect(ports[1].sent.at(-1)).not.toHaveProperty("payload.jsapi");
    act(() => {
      motion.matches = true;
      motion.dispatchEvent(new Event("change"));
    });
    expect(ports[1].sent.at(-1)).toMatchObject({
      type: "host:contextUpdate",
      payload: { reducedMotion: true },
    });
  });

  it("旧游戏保留宿主退出按钮，重复转发 Escape 保持确认层打开", () => {
    const { boot, onClose } = setup();
    boot();
    ready(ports[0], true);
    const hostExit = screen.getByRole("button", { name: copy.exit });
    expect(hostExit).toBeVisible();
    for (let attempt = 0; attempt < 2; attempt++) {
      act(() =>
        ports[0].receive({
          type: "game:event",
          payload: { name: "exit_requested" },
        }),
      );
      expect(
        screen.getByRole("region", { name: copy.confirmExit }),
      ).toBeVisible();
    }
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("region", { name: copy.confirmExit })).toBeNull();
    expect(hostExit).toHaveFocus();
    fireEvent.click(hostExit);
    expect(
      screen.getByRole("region", { name: copy.confirmExit }),
    ).toBeVisible();
    fireEvent.click(hostExit);
    expect(screen.queryByRole("region", { name: copy.confirmExit })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("应游戏声明接管退出，导航失败、重载和会话切换时立即恢复宿主按钮", () => {
    const session = makeSession();
    const { frame, rerender } = setup(session);
    const hostExit = () => document.querySelector(".minigame-exit");
    expect(hostExit()).toBeVisible();
    fireEvent.load(frame);
    ready(ports[0], true, true);
    expect(hostExit()).toBeNull();

    fireEvent.load(frame);
    expect(screen.getByRole("alert")).toHaveTextContent(copy.loadFailed);
    expect(hostExit()).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: copy.retryLoad }));
    expect(screen.getByText(copy.loading)).toBeVisible();
    expect(hostExit()).toBeVisible();
    const reloadedFrame = screen.getByTitle(copy.label);
    fireEvent.load(reloadedFrame);
    ready(ports[1], true, true);
    expect(hostExit()).toBeNull();

    rerender({ ...session });
    const nextFrame = screen.getByTitle(copy.label);
    expect(nextFrame).not.toBe(reloadedFrame);
    expect(ports[1].close).toHaveBeenCalledOnce();
    ready(ports[1], true, true);
    expect(hostExit()).toBeVisible();
    fireEvent.load(nextFrame);
    ready(ports[2], true, false);
    expect(hostExit()).toBeVisible();

    rerender({
      ...session,
      config: { ...session.config, entryUrl: "https://example.test/game" },
    });
    expect(screen.getByRole("alert")).toHaveTextContent(copy.unavailable);
    expect(hostExit()).toBeVisible();
  });

  it("正式挑战的 JSAPI 退出必须确认，继续挑战后焦点回到舞台", async () => {
    const { frame, boot, onClose } = setup();
    boot();
    ready(ports[0], true, true);
    expect(screen.queryByRole("button", { name: copy.exit })).toBeNull();
    const outcome = {
      type: "host:jsapiResponse",
      ok: true,
      data: { outcome: "confirm_shown" },
    };
    expect(await callJsapi(ports[0], "退出一")).toEqual({
      ...outcome,
      requestId: "退出一",
    });
    const confirm = screen.getByRole("region", { name: copy.confirmExit });
    const continueButton = within(confirm).getByRole("button", {
      name: copy.continue,
    });
    expect(continueButton).toHaveFocus();
    expect(await callJsapi(ports[0], "退出二", {})).toEqual({
      ...outcome,
      requestId: "退出二",
    });
    expect(confirm).toBeVisible();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(continueButton);
    expect(confirm).not.toBeInTheDocument();
    expect(frame.parentElement).toHaveFocus();
    expect(frame.parentElement).not.toHaveAttribute("inert");
  });

  it("复玩 JSAPI 回传已关闭，关闭期间拒绝再次调用", async () => {
    const { boot, onClose } = setup(makeSession("replay"));
    boot();
    ready(ports[0], true, true);
    expect(await callJsapi(ports[0], "复玩退出")).toEqual({
      type: "host:jsapiResponse",
      requestId: "复玩退出",
      ok: true,
      data: { outcome: "closed" },
    });
    expect(screen.queryByRole("region", { name: copy.confirmExit })).toBeNull();
    expect(await callJsapi(ports[0], "再次退出")).toMatchObject({
      type: "host:jsapiResponse",
      requestId: "再次退出",
      ok: false,
      error: { code: "DISALLOWED" },
    });
    act(() => vi.advanceTimersByTime(120));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("前置 JSAPI 调用不抢占握手，未知方法和跳过确认参数不会关闭宿主", async () => {
    const { frame, boot, onClose } = setup();
    boot();
    expect(await callJsapi(ports[0], "前置调用")).toMatchObject({
      type: "host:jsapiResponse",
      requestId: "前置调用",
      ok: false,
      error: { code: "NOT_READY" },
    });
    expect(screen.getByText(copy.loading)).toBeVisible();
    fireEvent.load(frame);
    ready(ports[1], true, true);
    expect(ports[0].close).toHaveBeenCalledOnce();
    expect(
      await callJsapi(ports[1], "未知方法", undefined, "ui.unknown"),
    ).toMatchObject({
      type: "host:jsapiResponse",
      requestId: "未知方法",
      ok: false,
      error: { code: "METHOD_NOT_FOUND" },
    });
    expect(
      await callJsapi(ports[1], "跳过确认", { skipConfirm: true }),
    ).toMatchObject({
      type: "host:jsapiResponse",
      requestId: "跳过确认",
      ok: false,
      error: { code: "INVALID_PARAMS" },
    });
    expect(screen.queryByRole("region", { name: copy.confirmExit })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("等待 12 秒后允许重载，并在正式模式下确认退出", () => {
    const { onClose } = setup();
    act(() => vi.advanceTimersByTime(12_000));
    expect(screen.getByRole("alert")).toHaveTextContent(copy.loadFailed);
    fireEvent.click(screen.getByRole("button", { name: copy.retryLoad }));
    expect(screen.getByText(copy.loading)).toBeVisible();
    fireEvent.keyDown(document, { key: "Escape" });
    const confirm = screen.getByRole("region", { name: copy.confirmExit });
    expect(within(confirm).getByText(copy.exitDetail)).toBeVisible();
    fireEvent.click(within(confirm).getByRole("button", { name: copy.exit }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("保留网络重试的请求标识和票据，轮换票据并主动清除游戏内冷却", async () => {
    const { boot, onClose, onSettled } = setup();
    boot();
    const port = ports[0];
    ready(port, true);
    const wrong = result(
      "incorrect",
      new Date(Date.now() + 2000).toISOString(),
    );
    const correct = result("correct");
    const answer = vi
      .spyOn(gameApi, "submitAnswer")
      .mockRejectedValueOnce(new GameApiError("NETWORK_ERROR", "连接中断"))
      .mockResolvedValueOnce(wrong)
      .mockResolvedValueOnce(correct);
    await submit(port, "round-1", "failed");
    expect(port.sent.at(-1)).toMatchObject({
      type: "host:response",
      requestId: "round-1",
      ok: false,
      error: { code: "NETWORK_ERROR" },
    });
    await submit(port, "round-1-retry", "failed");
    expect(answer.mock.calls[1].slice(0, 5)).toEqual(
      answer.mock.calls[0].slice(0, 5),
    );
    expect(port.sent.at(-2)).toMatchObject({
      type: "host:response",
      requestId: "round-1-retry",
      data: { result: "incorrect", hostWillClose: false },
    });
    expect(onSettled).toHaveBeenCalledWith(wrong);
    expect(onClose).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(2000));
    expect(port.sent.at(-1)).toMatchObject({
      type: "host:stateUpdate",
      payload: { cooldownUntil: null },
    });
    await submit(port, "round-2", "passed");
    expect(answer.mock.calls[2][3]).not.toBe(answer.mock.calls[1][3]);
    expect(answer.mock.calls[2][4]?.attemptToken).toBe("ticket-2");
    expect(port.sent.at(-1)).toMatchObject({
      data: { result: "correct", hostWillClose: true },
    });
    act(() => vi.advanceTimersByTime(120));
    expect(onClose).toHaveBeenCalledOnce();
    expect(onSettled).toHaveBeenLastCalledWith(correct);
  });

  it.each([
    { inGameCooldown: false, locked: false },
    { inGameCooldown: true, locked: true },
  ])("交由宿主展示惩罚 %o", async ({ inGameCooldown, locked }) => {
    const { boot, onClose } = setup();
    boot();
    ready(ports[0], inGameCooldown);
    vi.spyOn(gameApi, "submitAnswer").mockResolvedValue(
      result("incorrect", new Date(Date.now() + 1000).toISOString(), locked),
    );
    await submit(ports[0], "fail", "failed");
    expect(ports[0].sent.at(-1)).toMatchObject({
      data: { result: "incorrect", hostWillClose: true, locked },
    });
    act(() => vi.advanceTimersByTime(120));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("复玩只回本地结果，游戏主动退出可直接关闭", async () => {
    const { boot, onClose, onSettled } = setup(makeSession("replay"));
    boot();
    const port = ports[0];
    ready(port, true);
    const answer = vi.spyOn(gameApi, "submitAnswer");
    await submit(port, "round", "failed");
    expect(port.sent.at(-1)).toMatchObject({
      data: { result: "already_completed", hostWillClose: false },
    });
    act(() =>
      port.receive({ type: "game:exit", payload: { reason: "user_cancel" } }),
    );
    expect(onClose).toHaveBeenCalledOnce();
    expect(answer).not.toHaveBeenCalled();
    expect(onSettled).not.toHaveBeenCalled();
  });

  it("切换账号后关闭端口、中止请求并丢弃旧结算", async () => {
    const { boot, onSettled, onClose, rerender } = setup();
    boot();
    const port = ports[0];
    ready(port, true);
    let finish!: (value: GameAnswerResult) => void;
    const answer = vi.spyOn(gameApi, "submitAnswer").mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    await submit(port, "old", "passed");
    const signal = answer.mock.calls[0][5];
    rerender(null, false, "dark", "another-player");
    expect(signal?.aborted).toBe(true);
    expect(port.close).toHaveBeenCalled();
    expect(screen.queryByTitle(copy.label)).toBeNull();
    await act(async () => finish(result("correct")));
    act(() => vi.advanceTimersByTime(120));
    expect(onSettled).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
