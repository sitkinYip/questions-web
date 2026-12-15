import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { authState, gameApi } from "@/api/game.client";
import type { GameHome, GameHomeLetter } from "@/api/game.contracts";
import { AppDialog } from "@/components/ui/Dialog";
import { OverlayProvider } from "@/components/ui/OverlayProvider";
import { ThemeProvider } from "@/components/ui/ThemeProvider";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { overlayPriority } from "@/components/ui/overlay-context";
import { GameGate } from "@/features/game/GameContext";
import { gameKeys } from "@/features/game/game-queries";
import { makeHomeLetter, makePlayer } from "@/test/game-fixtures";
import { HomeLetterFlow } from "./HomeLetterFlow";

const loadAnimation = vi.hoisted(() => vi.fn());
vi.mock("lottie-web/build/player/lottie_light_canvas", () => ({
  default: { loadAnimation },
}));

const clients: QueryClient[] = [];

afterEach(() => {
  cleanup();
  authState.set(null);
  clients.splice(0).forEach((client) => client.clear());
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function checkPosition(dialog: HTMLElement, position: number, total: number) {
  const text = `第 ${position} 封，共 ${total} 封`;
  expect(dialog).toHaveAccessibleDescription(text);
  expect(within(dialog).getByText(text)).toHaveClass("sr-only");
  expect(within(dialog).queryByText(/^\d+\s*\/\s*\d+$/)).toBeNull();
}

function Blocker() {
  const [open, setOpen] = useState(true);
  return (
    <AppDialog
      overlayId="test-blocker"
      priority={overlayPriority.confirmation}
      open={open}
      onOpenChange={setOpen}
      accessibleTitle="待处理操作"
      overlayClassName="test-blocker-overlay"
      contentClassName="test-blocker"
    >
      <button onClick={() => setOpen(false)}>完成待处理操作</button>
    </AppDialog>
  );
}

function renderGame(
  items: GameHomeLetter[],
  options: {
    path?: string;
    mustChangePassword?: boolean;
    blocker?: boolean;
    legacy?: boolean;
  } = {},
) {
  authState.set({ token: "alice-token", playerId: "alice" });
  vi.spyOn(gameApi, "me").mockImplementation(async () => ({
    ...makePlayer(),
    id: authState.get()?.playerId ?? "alice",
    mustChangePassword: options.mustChangePassword ?? false,
  }));
  const data: GameHome = {
    assignments: { items: [] },
    rewards: { items: [] },
    notifications: { items: [] },
    ...(options.legacy ? {} : { homeLetters: { items } }),
  };
  const home = vi.spyOn(gameApi, "home").mockResolvedValue(data);
  vi.spyOn(gameApi, "notifications").mockResolvedValue(data.notifications);
  const ack = vi
    .spyOn(gameApi, "ackHomeLetter")
    .mockImplementation(async (letterId, body) => ({
      id: `receipt-${letterId}`,
      letterId,
      viewCount: 1,
      lastViewedAt: "2026-12-09T12:00:00Z",
      lastAction: body.action,
      lastRequestId: body.requestId,
    }));
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  clients.push(client);
  render(
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <ToastProvider>
          <OverlayProvider>
            <MemoryRouter initialEntries={[options.path ?? "/"]}>
              <Routes>
                <Route element={<GameGate />}>
                  <Route
                    path="/"
                    element={
                      <>
                        <h1>启程大厅</h1>
                        <Link to="/notifications">去来信页</Link>
                        {options.blocker && <Blocker />}
                      </>
                    }
                  />
                  <Route
                    path="/notifications"
                    element={
                      <>
                        <h1>来信页</h1>
                        <Link to="/">回到启程大厅</Link>
                      </>
                    }
                  />
                  <Route path="/play/:id" element={<h1>场次答题</h1>} />
                  <Route
                    path="/play/:id/content/:contentId"
                    element={<h1>星海信笺</h1>}
                  />
                </Route>
                <Route
                  path="/login"
                  element={<Link to="/">重新进入大厅</Link>}
                />
              </Routes>
            </MemoryRouter>
          </OverlayProvider>
        </ToastProvider>
      </QueryClientProvider>
    </ThemeProvider>,
  );
  return { ack, home, client, data };
}

it("按首批顺序展示至多三封，双击只回执一次，返回首页不复弹", async () => {
  const letters = [
    makeHomeLetter(),
    makeHomeLetter({
      id: "invite",
      title: "致远航者的星夜邀约",
      template: "invitation",
    }),
    makeHomeLetter({
      id: "news",
      title: "冬季星海信笺新样式上线",
      template: "announcement",
    }),
    makeHomeLetter({ id: "fourth", title: "第四封" }),
  ];
  const { ack, client, data } = renderGame(letters);
  const welcome = await screen.findByRole("dialog", { name: letters[0].title });
  checkPosition(welcome, 1, 3);
  const close = within(welcome).getByRole("button", { name: "关闭首页信" });
  act(() => {
    fireEvent.click(close);
    fireEvent.click(close);
  });
  const invitation = await screen.findByRole("dialog", {
    name: letters[1].title,
  });
  await act(async () => {
    client.setQueryData(gameKeys.home("alice"), {
      ...data,
      homeLetters: { items: letters.slice(1) },
    });
  });
  checkPosition(invitation, 2, 3);
  fireEvent.click(
    within(invitation).getByRole("button", { name: letters[1].buttonText }),
  );
  const announcement = await screen.findByRole("dialog", {
    name: letters[2].title,
  });
  checkPosition(announcement, 3, 3);
  fireEvent.keyDown(document, { key: "Escape" });
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(ack.mock.calls.map(([id, body]) => [id, body.action])).toEqual([
    [letters[0].id, "dismiss"],
    [letters[1].id, "cta"],
    [letters[2].id, "dismiss"],
  ]);
  const requestIds = ack.mock.calls.map(([, body]) => body.requestId);
  expect(requestIds.every(Boolean)).toBe(true);
  expect(new Set(requestIds).size).toBe(3);
  fireEvent.click(screen.getByRole("link", { name: "去来信页" }));
  fireEvent.click(screen.getByRole("link", { name: "回到启程大厅" }));
  expect(
    await screen.findByRole("heading", { name: "启程大厅" }),
  ).toBeVisible();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("回执失败时仍完成站内跳转，回到大厅再展示剩余信件", async () => {
  const letter = makeHomeLetter({
    actionUrl: "/notifications?from=home-letter",
  });
  const next = makeHomeLetter({
    id: "next",
    template: "announcement",
    title: "第二封公告",
  });
  const { ack } = renderGame([letter, next]);
  ack.mockRejectedValueOnce(new Error("回执服务暂不可用"));
  const first = await screen.findByRole("dialog", { name: letter.title });
  checkPosition(first, 1, 2);
  fireEvent.click(
    within(first).getByRole("button", { name: letter.buttonText }),
  );
  expect(await screen.findByRole("heading", { name: "来信页" })).toBeVisible();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("link", { name: "回到启程大厅" }));
  const second = await screen.findByRole("dialog", { name: next.title });
  checkPosition(second, 2, 2);
  expect(ack).toHaveBeenCalledExactlyOnceWith(letter.id, {
    action: "cta",
    requestId: expect.any(String),
  });
});

it("确认外链时用隔离的新窗口打开", async () => {
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  const letter = makeHomeLetter({ actionUrl: "https://example.com/观测" });
  renderGame([letter]);
  fireEvent.click(
    await screen.findByRole("button", { name: letter.buttonText }),
  );
  expect(open).toHaveBeenCalledExactlyOnceWith(
    new URL(letter.actionUrl).href,
    "_blank",
    "noopener,noreferrer",
  );
  expect(
    await screen.findByRole("heading", { name: "启程大厅" }),
  ).toBeVisible();
});

it("切换账号和退出后重登都会重新处理相同 ID 的信件", async () => {
  const letter = makeHomeLetter();
  const { ack } = renderGame([letter]);
  fireEvent.click(await screen.findByRole("button", { name: "关闭首页信" }));
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  act(() => authState.set({ token: "bob-token", playerId: "bob" }));
  fireEvent.click(await screen.findByRole("button", { name: "关闭首页信" }));
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  act(() => authState.set(null));
  const login = await screen.findByRole("link", { name: "重新进入大厅" });
  act(() => authState.set({ token: "bob-token", playerId: "bob" }));
  fireEvent.click(login);
  expect(
    await screen.findByRole("dialog", { name: letter.title }),
  ).toBeVisible();
  expect(ack).toHaveBeenCalledTimes(2);
  expect(ack.mock.calls[0][1].requestId).not.toBe(
    ack.mock.calls[1][1].requestId,
  );
});

it("阻断弹层处理完毕后才进入首页信", async () => {
  const letter = makeHomeLetter();
  const { home, ack } = renderGame([letter], { blocker: true });
  expect(
    await screen.findByRole("dialog", { name: "待处理操作" }),
  ).toBeVisible();
  await waitFor(() => expect(home).toHaveBeenCalled());
  expect(
    screen.queryByRole("dialog", { name: letter.title }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "完成待处理操作" }));
  expect(
    await screen.findByRole("dialog", { name: letter.title }),
  ).toBeVisible();
  expect(ack).not.toHaveBeenCalled();
});

it.each([
  ["/play/first", "场次答题"],
  ["/play/first/content/letter", "星海信笺"],
] as const)("在 %s 停留时不展示首页信", async (path, heading) => {
  const { home } = renderGame([makeHomeLetter()], { path });
  expect(await screen.findByRole("heading", { name: heading })).toBeVisible();
  expect(home).not.toHaveBeenCalled();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("强制改密时不查询或展示首页信", async () => {
  const { home } = renderGame([makeHomeLetter()], { mustChangePassword: true });
  expect(await screen.findByRole("heading", { name: /密码/ })).toBeVisible();
  expect(home).not.toHaveBeenCalled();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("没有首页信字段的后端可以正常进入大厅", async () => {
  const { client } = renderGame([], { legacy: true });
  expect(
    await screen.findByRole("heading", { name: "启程大厅" }),
  ).toBeVisible();
  await waitFor(() =>
    expect(client.getQueryState(gameKeys.home("alice"))?.status).toBe(
      "success",
    ),
  );
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

const animated = makeHomeLetter({
  template: "immersive",
  hideTitle: true,
  heroType: "lottie",
  heroUrl: "/star.json",
  badgeText: "",
  subtitle: "",
  content: "",
  buttonText: "",
  dismissible: false,
});

function pendingAnimation() {
  let finish!: (response: Response) => void;
  const response = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  const fetcher = vi.fn<typeof fetch>(() => response);
  vi.stubGlobal("fetch", fetcher);
  return {
    fetcher,
    signal: () => fetcher.mock.calls[0][1]?.signal,
    finish: () =>
      finish(
        Response.json({
          w: 300,
          h: 300,
          fr: 30,
          ip: 0,
          op: 30,
          layers: [{ ty: 4 }],
        }),
      ),
  };
}

async function tick(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

async function renderQueue(letters: GameHomeLetter[], isLoaded = true) {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  authState.set({ token: "alice-token", playerId: "alice" });
  const ack = vi
    .spyOn(gameApi, "ackHomeLetter")
    .mockRejectedValue(new Error("离线"));
  const download = pendingAnimation();
  const events = new Map<string, () => void>();
  const instance = {
    isLoaded,
    play: vi.fn(),
    pause: vi.fn(),
    destroy: vi.fn(),
    resize: vi.fn(),
    addEventListener: (name: string, fn: () => void) => events.set(name, fn),
  };
  loadAnimation.mockReset().mockImplementation(({ container }) => {
    container.append(document.createElement("canvas"));
    return instance;
  });
  const tree = (blocked: boolean) => (
    <MemoryRouter>
      <OverlayProvider>
        {blocked && <Blocker />}
        <HomeLetterFlow playerId="alice" enabled letters={letters} />
      </OverlayProvider>
    </MemoryRouter>
  );
  const view = render(tree(false));
  await act(async () => {
    await vi.dynamicImportSettled();
  });
  return {
    ...download,
    ack,
    instance,
    loaded: () => act(() => events.get("DOMLoaded")?.()),
    block: () => view.rerender(tree(true)),
  };
}

it("静默期下载和首帧解码完成才弹出，同一实例首帧可见且零重复请求", async () => {
  const { fetcher, finish, loaded, instance } = await renderQueue(
    [animated],
    false,
  );
  await tick(1000);
  expect(screen.queryByRole("dialog")).toBeNull();
  await act(async () => finish());
  expect(loadAnimation).toHaveBeenCalledTimes(1);
  expect(instance.play).not.toHaveBeenCalled();
  await tick(1499);
  expect(document.querySelector(".home-letter-overlay")).toBeNull();
  loaded();
  const dialog = screen.getByRole("dialog");
  expect(
    dialog.querySelector('.home-letter__lottie[data-ready="true"] canvas'),
  ).toBeInTheDocument();
  expect(
    dialog.querySelector(".home-letter__loading, .home-letter__close"),
  ).toBeNull();
  expect(instance.play).toHaveBeenCalledOnce();
  await tick(100);
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(loadAnimation).toHaveBeenCalledTimes(1);
});

it.each([true, false])(
  "超出 2500ms 提供星环及立即关闭，dismissible=%s 时按权限决定回执",
  async (dismissible) => {
    const next = makeHomeLetter({ id: "next", title: "下一封" });
    const { signal, finish, ack } = await renderQueue([
      { ...animated, dismissible },
      next,
    ]);
    await tick(2499);
    expect(screen.queryByRole("dialog")).toBeNull();
    await tick(1);
    const dialog = screen.getByRole("dialog");
    expect(dialog.closest(".home-letter-overlay")).toHaveAttribute(
      "data-home-letter-template",
      "immersive",
    );
    expect(
      within(dialog).getByRole("status").querySelector(".star-ring-loader svg"),
    ).toBeInTheDocument();
    const close = within(dialog).getByRole("button", { name: /关闭首页信/ });
    expect(close).toBeEnabled();
    expect(signal()?.aborted).toBe(false);
    fireEvent.click(close);
    expect(signal()?.aborted).toBe(true);
    if (dismissible)
      expect(ack).toHaveBeenCalledExactlyOnceWith(
        animated.id,
        expect.objectContaining({ action: "dismiss" }),
      );
    else expect(ack).not.toHaveBeenCalled();
    await act(async () => finish());
    expect(loadAnimation).not.toHaveBeenCalled();
    checkPosition(screen.getByRole("dialog", { name: next.title }), 2, 2);
  },
);

it("超过静默窗口仍复用原下载，准备好立即收起跳过等待并恢复强制确认", async () => {
  const { fetcher, finish, ack } = await renderQueue([animated]);
  await tick(2500);
  expect(screen.getByRole("button", { name: /跳过等待/ })).toBeEnabled();
  await act(async () => finish());
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(
    document.querySelector(".home-letter__loading, .home-letter__close"),
  ).toBeNull();
  expect(document.querySelector(".home-letter__lottie")).toHaveAttribute(
    "data-ready",
    "true",
  );
  fireEvent.keyDown(document, { key: "Escape" });
  fireEvent.click(document.querySelector(".home-letter__stage")!);
  expect(ack).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "确认" }));
  expect(ack).toHaveBeenCalledExactlyOnceWith(
    animated.id,
    expect.objectContaining({ action: "cta" }),
  );
});

it("20 秒总超时中止下载，纯动效有可读兜底，跳过失败的强制信不发回执", async () => {
  const { signal, ack } = await renderQueue([animated]);
  await tick(19_999);
  expect(screen.getByRole("status")).toHaveTextContent("正在加载动效");
  await tick(1);
  expect(signal()?.aborted).toBe(true);
  expect(screen.getByRole("status")).toHaveTextContent("动效暂时无法播放");
  expect(screen.getByRole("button", { name: "确认" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "关闭首页信" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(ack).not.toHaveBeenCalled();
});

it("静默下载时被阻断，旧定时器和迟到响应都不会打开信件", async () => {
  const { block, finish, signal, ack } = await renderQueue([animated]);
  await tick(2000);
  block();
  expect(signal()?.aborted).toBe(true);
  await act(async () => finish());
  await tick(3000);
  expect(screen.getByRole("dialog", { name: "待处理操作" })).toBeVisible();
  expect(document.querySelector(".home-letter")).toBeNull();
  expect(loadAnimation).not.toHaveBeenCalled();
  expect(ack).not.toHaveBeenCalled();
});

it.each(["离开大厅", "切换账号", "登出"])(
  "%s 时立即中止静默预加载，旧响应不误弹",
  async (action) => {
    const { fetcher, signal, finish } = pendingAnimation();
    const { ack, home, data } = renderGame([animated]);
    await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    home.mockResolvedValue({ ...data, homeLetters: { items: [] } });
    if (action === "离开大厅")
      fireEvent.click(screen.getByRole("link", { name: "去来信页" }));
    else
      act(() =>
        authState.set(
          action === "登出" ? null : { token: "bob-token", playerId: "bob" },
        ),
      );
    expect(signal()?.aborted).toBe(true);
    await act(async () => finish());
    expect(document.querySelector(".home-letter-overlay")).toBeNull();
    expect(ack).not.toHaveBeenCalled();
  },
);

it.each([true, false])(
  "展示当前信时静默预热下一封，切换时复用下载（已解析=%s）",
  async (cached) => {
    const first = makeHomeLetter({ id: "first" });
    const { fetcher, finish, signal } = await renderQueue([first, animated]);
    expect(screen.getByRole("dialog", { name: first.title })).toBeVisible();
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(
      animated.heroUrl,
      expect.objectContaining({ credentials: "omit" }),
    );
    if (cached) await act(async () => finish());
    expect(loadAnimation).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "关闭首页信" }));
    expect(signal()?.aborted).toBe(false);
    if (!cached) await act(async () => finish());
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    checkPosition(screen.getByRole("dialog"), 2, 2);
    expect(
      document.querySelector(".home-letter__lottie canvas"),
    ).toBeInTheDocument();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(loadAnimation).toHaveBeenCalledTimes(1);
  },
);
