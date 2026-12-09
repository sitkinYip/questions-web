import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { GameHomeLetter } from "@/api/game.contracts";
import { OverlayProvider } from "@/components/ui/OverlayProvider";
import { uiCopy } from "@/config/ui-copy";
import { makeHomeLetter } from "@/test/game-fixtures";
import { HomeLetterModal } from "./HomeLetterModal";

const lottie = vi.hoisted(() => ({
  imported: vi.fn(),
  loadAnimation: vi.fn(),
}));
vi.mock("lottie-web/build/player/lottie_light", () => {
  lottie.imported();
  return { default: { loadAnimation: lottie.loadAnimation } };
});

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete document.documentElement.dataset.theme;
});

function renderLetter(letter: GameHomeLetter, onAction = vi.fn()) {
  return render(
    <MemoryRouter>
      <OverlayProvider>
        <HomeLetterModal
          letter={letter}
          open
          position={1}
          total={2}
          onAction={onAction}
          onExitComplete={vi.fn()}
        />
      </OverlayProvider>
    </MemoryRouter>,
  );
}

const lottieLetter = makeHomeLetter({
  heroType: "lottie",
  heroUrl: "/stars.json",
  heroPosterUrl: "/stars.png",
  heroLoop: true,
});
const animationData = {
  w: 320,
  h: 240,
  ip: 0,
  op: 40,
  fr: 20,
  layers: [{ ty: 4 }],
};

function mockAnimation() {
  const events = new Map<string, () => void>();
  const instance = {
    play: vi.fn(),
    goToAndStop: vi.fn(),
    destroy: vi.fn(),
    addEventListener: (name: string, handler: () => void) =>
      events.set(name, handler),
  };
  lottie.loadAnimation.mockReturnValue(instance);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(animationData)),
  );
  return {
    instance,
    trigger: (name: string) => act(() => events.get(name)?.()),
  };
}

it.each([
  ["welcome", "auto"],
  ["invitation", "dark"],
  ["announcement", "light"],
] as const)(
  "使用 %s 模板和 %s 主题，展示标题和等宽队列序号",
  async (template, themeMode) => {
    document.documentElement.dataset.theme =
      themeMode === "dark" ? "light" : "dark";
    const letter = makeHomeLetter({ template, themeMode });
    renderLetter(letter);
    const dialog = await screen.findByRole("dialog", { name: letter.title });
    expect(dialog).toHaveAttribute("data-home-letter-template", template);
    if (themeMode === "auto")
      expect(dialog).not.toHaveAttribute("data-home-letter-theme");
    else expect(dialog).toHaveAttribute("data-home-letter-theme", themeMode);
    expect(document.documentElement.dataset.theme).toBe(
      themeMode === "dark" ? "light" : "dark",
    );
    expect(dialog.querySelector(".home-letter__title")).toHaveTextContent(
      letter.title,
    );
    expect(
      within(dialog).getByRole("heading", { name: letter.title }),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("1 / 2").parentElement).toHaveClass(
      "tabular-nums",
    );
    expect(dialog.querySelector(".home-letter__hero")).toBeNull();
    expect(lottie.imported).not.toHaveBeenCalled();
  },
);

it("为主图、正文高亮、链接、图片和视频复用媒体查看器与富文本", async () => {
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  renderLetter(
    makeHomeLetter({
      template: "announcement",
      heroType: "image",
      heroUrl: "/hero.png",
      content:
        "[[星穹琉璃]] ((前往最新场次||/play/stars))\n{{/preview.png}}\n<<https://assets.example/letter.mp4||/poster.png>>",
    }),
  );
  expect(screen.getByText("星穹琉璃").tagName).toBe("MARK");
  expect(screen.getByRole("link", { name: "前往最新场次" })).toHaveAttribute(
    "href",
    "/play/stars",
  );
  for (const [label, url] of [
    ["放大查看信件主图", "/hero.png"],
    ["放大查看图片", "/preview.png"],
  ]) {
    fireEvent.click(await screen.findByRole("button", { name: label }));
    const viewer = await screen.findByRole("dialog", {
      name: uiCopy.mediaViewer.imageTitle,
    });
    expect(within(viewer).getByRole("img")).toHaveAttribute("src", url);
    fireEvent.keyDown(document, { key: "Escape" });
  }
  fireEvent.click(await screen.findByRole("button", { name: "展开视频" }));
  const viewer = await screen.findByRole("dialog", {
    name: uiCopy.mediaViewer.videoTitle,
  });
  expect(viewer.querySelector("video")).toHaveAttribute(
    "poster",
    "/poster.png",
  );
});

it("内联视频静音自动播，可开声、再静音，并在全屏退出后恢复静音内联", async () => {
  const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  const pause = vi
    .spyOn(HTMLMediaElement.prototype, "pause")
    .mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "duration", "get").mockReturnValue(40);
  const onAction = vi.fn();
  const letter = makeHomeLetter({
    template: "invitation",
    heroType: "video",
    heroUrl: "/invitation.mp4",
    heroPosterUrl: "/invitation.png",
    heroLoop: true,
  });
  renderLetter(letter, onAction);
  const dialog = await screen.findByRole("dialog", { name: letter.title });
  const video = dialog.querySelector("video")!;
  expect(video).toHaveProperty("muted", true);
  expect(video).toHaveProperty("autoplay", true);
  expect(video).toHaveProperty("playsInline", true);
  expect(video).toHaveProperty("loop", true);
  expect(video).toHaveAttribute("poster", letter.heroPosterUrl);
  video.currentTime = 10;
  fireEvent.timeUpdate(video);
  expect(
    dialog.querySelector(".home-letter__video-progress > div"),
  ).toHaveStyle({ transform: "scaleX(0.25)" });

  fireEvent.click(within(dialog).getByRole("button", { name: "轻触开声" }));
  expect(video.muted).toBe(false);
  expect(play).toHaveBeenCalledOnce();
  fireEvent.click(
    within(dialog).getByRole("button", { name: "有声，点击静音" }),
  );
  expect(video.muted).toBe(true);
  fireEvent.click(within(dialog).getByRole("button", { name: "轻触开声" }));
  fireEvent.click(
    within(dialog).getByRole("button", { name: "全屏播放信件视频" }),
  );
  expect(pause).toHaveBeenCalled();
  const viewer = await screen.findByRole("dialog", {
    name: uiCopy.mediaViewer.videoTitle,
  });
  expect(viewer.querySelector("video")).toHaveAttribute("src", letter.heroUrl);
  expect(
    screen.queryByRole("dialog", { name: letter.title }),
  ).not.toBeInTheDocument();
  fireEvent.keyDown(document, { key: "Escape" });
  const restored = await screen.findByRole("dialog", { name: letter.title });
  expect(restored.querySelector("video")).toHaveProperty("muted", true);
  expect(
    within(restored).getByRole("button", { name: "轻触开声" }),
  ).toBeVisible();
  expect(onAction).not.toHaveBeenCalled();
});

it("不可关闭的首页信屏蔽蒙层和 ESC，主按钮照常确认", async () => {
  const onAction = vi.fn();
  renderLetter(makeHomeLetter({ dismissible: false }), onAction);
  expect(
    screen.queryByRole("button", { name: "关闭首页信" }),
  ).not.toBeInTheDocument();
  await act(async () => {});
  fireEvent.pointerDown(document.querySelector(".home-letter-overlay")!, {
    button: 0,
  });
  fireEvent.keyDown(document, { key: "Escape" });
  expect(onAction).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "开启星海之旅" }));
  expect(onAction).toHaveBeenCalledExactlyOnceWith("cta");
});

it("动态加载轻量播放器，保持循环设置并在卸载时销毁实例", async () => {
  vi.stubGlobal("matchMedia", undefined);
  const { instance, trigger } = mockAnimation();
  const view = renderLetter(lottieLetter);
  await waitFor(() => expect(lottie.loadAnimation).toHaveBeenCalledTimes(1));
  expect(lottie.imported).toHaveBeenCalledOnce();
  expect(fetch).toHaveBeenCalledWith(lottieLetter.heroUrl, {
    signal: expect.any(AbortSignal),
    credentials: "omit",
  });
  expect(lottie.loadAnimation).toHaveBeenCalledWith(
    expect.objectContaining({ animationData, renderer: "svg", loop: true }),
  );
  trigger("DOMLoaded");
  expect(instance.play).toHaveBeenCalledOnce();
  expect(document.querySelector(".home-letter__lottie")).toHaveAttribute(
    "data-ready",
    "true",
  );
  expect(screen.queryByText(/lottie/i)).not.toBeInTheDocument();
  view.unmount();
  expect(instance.destroy).toHaveBeenCalledOnce();
});

it("减少动画时停在首帧，响应系统设置变化", async () => {
  const motion = Object.assign(new EventTarget(), { matches: true });
  vi.stubGlobal("matchMedia", (query: string) =>
    query.includes("reduced-motion")
      ? motion
      : Object.assign(new EventTarget(), { matches: false }),
  );
  const { instance, trigger } = mockAnimation();
  renderLetter(lottieLetter);
  await waitFor(() => expect(lottie.loadAnimation).toHaveBeenCalled());
  trigger("DOMLoaded");
  expect(instance.goToAndStop).toHaveBeenCalledExactlyOnceWith(0, true);
  expect(instance.play).not.toHaveBeenCalled();
  motion.matches = false;
  act(() => {
    motion.dispatchEvent(new Event("change"));
  });
  expect(instance.play).toHaveBeenCalledOnce();
});

it.each([
  ["无效 JSON", () => new Response("{坏数据")],
  ["结构无效", () => Response.json({ layers: [] })],
  ["数据超限且未声明长度", () => new Response(" ".repeat(1024 * 1024 + 1))],
])("%s 时降级为海报", async (_condition, response) => {
  const fetcher = vi.fn(async () => response());
  vi.stubGlobal("fetch", fetcher);
  renderLetter(lottieLetter);
  await waitFor(() => expect(fetcher.mock.calls.length).toBeGreaterThan(0));
  const signal = vi.mocked(fetch).mock.calls[0][1]!.signal;
  await waitFor(() => expect(signal?.aborted).toBe(true));
  expect(lottie.loadAnimation).not.toHaveBeenCalled();
  expect(document.querySelector(".home-letter__hero img")).toHaveAttribute(
    "src",
    lottieLetter.heroPosterUrl,
  );
});

it("播放器报错且未配置海报时，隐藏主视觉并销毁实例", async () => {
  const { instance, trigger } = mockAnimation();
  renderLetter({ ...lottieLetter, heroPosterUrl: "" });
  await waitFor(() => expect(lottie.loadAnimation).toHaveBeenCalled());
  trigger("DOMLoaded");
  expect(document.querySelector(".home-letter__hero")).toBeVisible();
  trigger("error");
  expect(document.querySelector(".home-letter__hero")).not.toBeVisible();
  expect(instance.destroy).toHaveBeenCalledOnce();
});
