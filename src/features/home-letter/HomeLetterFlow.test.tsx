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

const clients: QueryClient[] = [];

afterEach(() => {
  cleanup();
  authState.set(null);
  clients.splice(0).forEach((client) => client.clear());
  vi.restoreAllMocks();
});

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
  expect(within(welcome).getByText("1 / 3")).toBeVisible();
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
  expect(within(invitation).getByText("2 / 3")).toBeVisible();
  fireEvent.click(
    within(invitation).getByRole("button", { name: letters[1].buttonText }),
  );
  const announcement = await screen.findByRole("dialog", {
    name: letters[2].title,
  });
  expect(within(announcement).getByText("3 / 3")).toBeVisible();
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
  expect(within(first).getByText("1 / 2")).toBeVisible();
  fireEvent.click(
    within(first).getByRole("button", { name: letter.buttonText }),
  );
  expect(await screen.findByRole("heading", { name: "来信页" })).toBeVisible();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("link", { name: "回到启程大厅" }));
  const second = await screen.findByRole("dialog", { name: next.title });
  expect(within(second).getByText("2 / 2")).toBeVisible();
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
