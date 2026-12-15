import { once } from "node:events";
import { createServer } from "node:http";
import {
  expect,
  test,
  type Locator,
  type Page,
  type TestInfo,
} from "@playwright/test";
import type { GameHomeLetter, HomeLetterAckResult } from "@/api/game.contracts";
import { makeHomeLetter } from "@/test/game-fixtures";
import { fulfillJson, login, mockStarwardApi } from "./fixtures";
import { editorPreviewHost } from "./editor-preview-host";
import { letterAnimation } from "./home-letter-animation";
import { visibleBox } from "./layout-assertions";

async function capture(page: Page, info: TestInfo, kind: string) {
  const name = `web-${page.viewportSize()?.width}-${kind}.png`;
  const body = await page.screenshot({
    animations: "disabled",
    path:
      process.env.HOME_LETTER_SHOTS && info.project.name === "chromium"
        ? `${process.env.HOME_LETTER_SHOTS}/${name}`
        : undefined,
  });
  await info.attach(name, { body, contentType: "image/png" });
}

async function expectQueue(dialog: Locator, position: number, total: number) {
  const description = `第 ${position} 封，共 ${total} 封`;
  await expect(dialog).toHaveAccessibleDescription(description);
  await expect(
    dialog.locator(".sr-only").filter({ hasText: description }),
  ).toHaveCSS("width", "1px");
  await expect(dialog.locator(".home-letter__counter")).toHaveCount(0);
  await expect(dialog.getByText(/^\d+\s*\/\s*\d+$/)).toHaveCount(0);
}

async function mockHomeLetters(page: Page, items: GameHomeLetter[]) {
  const { assignment } = await mockStarwardApi(page);
  const receipts: Array<{
    letterId: string;
    action: HomeLetterAckResult["lastAction"];
    requestId: string;
  }> = [];
  await page.route("**/api/questions/v1/home", (route) => {
    expect(route.request().headers()["x-home-letter-templates"]).toBe(
      "welcome,invitation,announcement,immersive",
    );
    return fulfillJson(route, {
      assignments: { items: [assignment] },
      rewards: { items: [] },
      notifications: { items: [] },
      homeLetters: { items },
    });
  });
  await page.route("**/api/questions/v1/home-letters/*/ack", (route) => {
    const letterId = decodeURIComponent(
      new URL(route.request().url()).pathname.split("/").at(-2) ?? "",
    );
    const { action, requestId } = route.request().postDataJSON();
    receipts.push({ letterId, action, requestId });
    return fulfillJson(route, {
      id: `receipt-${letterId}`,
      letterId,
      viewCount: 1,
      lastViewedAt: "2026-12-09T12:00:00Z",
      lastAction: action,
      lastRequestId: requestId,
    });
  });
  return receipts;
}

const stars = {
  v: "5.13.0",
  w: 320,
  h: 240,
  fr: 30,
  ip: 0,
  op: 60,
  layers: [
    {
      ddd: 0,
      ind: 1,
      ty: 4,
      sr: 1,
      ip: 0,
      op: 60,
      st: 0,
      ks: {
        o: { a: 0, k: 100 },
        r: { a: 0, k: 0 },
        p: { a: 0, k: [160, 120, 0] },
        a: { a: 0, k: [0, 0, 0] },
        s: { a: 0, k: [100, 100, 100] },
      },
      shapes: [
        {
          ty: "sr",
          sy: 1,
          d: 1,
          pt: { a: 0, k: 4 },
          p: { a: 0, k: [0, 0] },
          r: { a: 0, k: 0 },
          or: { a: 0, k: 74 },
          os: { a: 0, k: 0 },
          ir: { a: 0, k: 23 },
          is: { a: 0, k: 35 },
        },
        {
          ty: "fl",
          c: { a: 0, k: [0.55, 0.71, 1, 1] },
          o: { a: 0, k: 100 },
          r: 1,
        },
      ],
    },
  ],
};

test.describe("移动端首页信", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("依序展示三款信件，支持主题锁定和图片放大，处理后返回大厅不复弹", async ({
    page,
  }, info) => {
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    const letters = [
      makeHomeLetter({
        heroType: "lottie",
        heroUrl: "/home-letter-stars.json",
        heroLoop: true,
        content:
          "愿这一程星海，成为你旅途里最安静也最明亮的一页。\n\n我们已为你备好 [[第一场星轨启程]]，也可随时查阅 ((星旅指南||/notifications))。",
      }),
      makeHomeLetter({
        id: "invitation",
        template: "invitation",
        themeMode: "dark",
        title: "致远航者的星夜邀约",
        badgeText: "定向邀约",
        subtitle: "有效期至本周日",
        heroType: "video",
        heroUrl: "/home-letter-invitation.mp4",
        heroPosterUrl: "https://assets.example/invitation.svg",
        dismissible: false,
        content:
          "星穹观测台将于 [[今晚 20:00]] 限时开启。\n\n若你已准备好，点击下方按钮即可直达专属场次。",
        buttonText: "赴这场星约",
      }),
      makeHomeLetter({
        id: "announcement",
        template: "announcement",
        themeMode: "light",
        title: "冬季星海信笺新样式上线",
        badgeText: "站内公告",
        subtitle: "12 月 9 日",
        content:
          "星海信笺现已新增 [[星穹琉璃]]、[[晨雾画报]] 与 [[星轨鎏金]] 三款典藏笺纸。\n{{https://assets.example/papers.svg}}\n也可点击 ((前往最新场次||/play/assignment1)) 探索新章节。",
        buttonText: "立即查看",
      }),
    ];
    const receipts = await mockHomeLetters(page, letters);
    await page.route("**/home-letter-stars.json", (route) =>
      fulfillJson(route, stars),
    );
    await page.route("**/home-letter-invitation.mp4", (route) =>
      route.fulfill({ status: 204 }),
    );
    await login(page);

    const welcome = page.getByRole("dialog", { name: letters[0].title });
    await expect(welcome).toHaveAttribute(
      "data-home-letter-template",
      "welcome",
    );
    await expect(welcome).toHaveCSS("color-scheme", "light");
    await expect(
      welcome.locator('.home-letter__lottie[data-ready="true"] svg'),
    ).toBeVisible();
    await expect(welcome.getByText(/lottie/i)).toHaveCount(0);
    await expectQueue(welcome, 1, 3);
    await expect(
      welcome.getByRole("link", { name: "星旅指南" }),
    ).toHaveAttribute("href", "/notifications");
    await expect(welcome.locator("mark")).toHaveText("第一场星轨启程");
    await expect(welcome.locator(".home-letter__footer-note")).toHaveText(
      letters[0].subtitle,
    );
    await capture(page, info, "light-welcome");
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await expect(welcome).toHaveCSS("color-scheme", "dark");
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await expect(welcome).toHaveCSS("color-scheme", "light");
    await page.mouse.click(8, 8);

    const invitation = page.getByRole("dialog", { name: letters[1].title });
    await expect(invitation).toHaveAttribute(
      "data-home-letter-template",
      "invitation",
    );
    await expect(invitation).toHaveCSS("color-scheme", "dark");
    await expectQueue(invitation, 2, 3);
    await expect(invitation.locator(".home-letter__hero--video")).toHaveCSS(
      "aspect-ratio",
      "16 / 10",
    );
    await expect(invitation.locator("video")).toHaveJSProperty("muted", true);
    await expect(
      invitation.getByRole("button", { name: "关闭首页信" }),
    ).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.mouse.click(8, 8);
    await expect(invitation).toBeVisible();
    await capture(page, info, "dark-invitation");
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await invitation
      .getByRole("button", { name: letters[1].buttonText })
      .click();

    const announcement = page.getByRole("dialog", { name: letters[2].title });
    await expect(announcement).toHaveAttribute(
      "data-home-letter-template",
      "announcement",
    );
    await expect(announcement).toHaveCSS("color-scheme", "light");
    await expectQueue(announcement, 3, 3);
    await expect(announcement.locator(".home-letter__hero")).toHaveCount(0);
    await expect(announcement.locator("mark")).toHaveText([
      "星穹琉璃",
      "晨雾画报",
      "星轨鎏金",
    ]);
    await capture(page, info, "light-announcement");
    await announcement.getByRole("button", { name: "放大查看图片" }).click();
    const viewer = page.getByRole("dialog", { name: "图片预览" });
    await expect(viewer.getByRole("img")).toHaveAttribute(
      "src",
      "https://assets.example/papers.svg",
    );
    await viewer.getByRole("button", { name: "关闭媒体预览" }).click();
    await announcement.getByRole("button", { name: "关闭首页信" }).click();
    await expect(announcement).toHaveCount(0);

    const nav = page.getByRole("navigation", { name: "冒险导航" });
    await nav.getByRole("link", { name: "来信", exact: true }).click();
    await expect(page).toHaveURL(/\/notifications$/);
    await nav.getByRole("link", { name: "启程", exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(
      page.getByRole("heading", { name: "启程", exact: true }),
    ).toBeVisible();
    await expect(page.locator(".home-letter")).toHaveCount(0);
    await expect
      .poll(() => receipts.map(({ letterId, action }) => [letterId, action]))
      .toEqual([
        [letters[0].id, "dismiss"],
        [letters[1].id, "cta"],
        [letters[2].id, "dismiss"],
      ]);
    expect(receipts.every(({ requestId }) => requestId.length > 0)).toBe(true);
    expect(new Set(receipts.map(({ requestId }) => requestId)).size).toBe(3);
  });
});

test.describe("桌面端首页信", () => {
  test.use({ viewport: { width: 1366, height: 820 } });

  test("公告长正文独立滚动，确认后可通过站内收藏入口离场", async ({ page }) => {
    const letter = makeHomeLetter({
      id: "long-announcement",
      template: "announcement",
      title: "冬季星海信笺新样式上线",
      content: "你可以在星海信笺中重温已解锁的来信。\n\n".repeat(45),
      buttonText: "查看收藏",
      actionUrl: "/rewards",
    });
    const receipts = await mockHomeLetters(page, [letter]);
    await login(page);
    const dialog = page.getByRole("dialog", { name: letter.title });
    await expect(dialog).toHaveCSS("width", "480px");
    const reading = dialog.getByRole("region", { name: "信件正文" });
    await reading.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    expect(
      await reading.evaluate((element) => element.scrollTop),
    ).toBeGreaterThan(0);
    const confirm = dialog.getByRole("button", { name: letter.buttonText });
    await expect(confirm).toBeInViewport();
    await confirm.click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/\/rewards$/);
    await expect
      .poll(() => receipts[0])
      .toMatchObject({ letterId: letter.id, action: "cta" });
  });
});

const immersive = makeHomeLetter({
  template: "immersive",
  title: "冬夜，星轨再次相遇",
  hideTitle: true,
  badgeText: "",
  subtitle: "",
  content: "",
  heroType: "lottie",
  heroLoop: true,
  heroUrl: "https://media.example.test/star.json",
  buttonText: "",
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1366, height: 820 },
]) {
  test.describe(`极光首页信 ${viewport.width}`, () => {
    test.use({ viewport });
    for (const theme of ["light", "dark"] as const) {
      test(`${theme} 纯动效居中、空白关闭与图文确认`, async ({
        page,
      }, info) => {
        await page.emulateMedia({
          colorScheme: theme,
          reducedMotion: "reduce",
        });
        const mixed = {
          ...immersive,
          id: "mixed",
          hideTitle: false,
          dismissible: false,
          badgeText: "冬夜来信",
          subtitle: "十二月的观星邀约",
          content:
            "沿着星轨收集散落的线索。\n完成旅程，去收藏里点亮你的 [[冬夜纪念章]]。",
          buttonText: "打开收藏",
          actionUrl: "/rewards",
        };
        const receipts = await mockHomeLetters(page, [immersive, mixed]);
        let downloads = 0;
        await page.route(immersive.heroUrl, (route) => {
          downloads++;
          return fulfillJson(route, letterAnimation());
        });
        await login(page);
        const dialog = page.locator(".home-letter");
        const canvas = dialog.locator(
          '.home-letter__lottie[data-ready="true"] canvas',
        );
        const snapshot = async (kind: string) => {
          await expect(canvas).toBeVisible();
          await expect(dialog).toHaveCSS("color-scheme", theme);
          await expect(dialog).toHaveCSS("box-shadow", "none");
          await expect(dialog).toHaveCSS("border-top-width", "0px");
          expect(
            await dialog.evaluate(
              (node) => node.scrollWidth <= node.clientWidth,
            ),
          ).toBe(true);
          await capture(page, info, `${theme}-${kind}`);
        };
        await expect(canvas).toBeVisible();
        await expect(dialog).toHaveAccessibleName(immersive.title);
        await expectQueue(dialog, 1, 2);
        await expect(dialog.locator(".home-letter__loading")).toHaveCount(0);
        expect(
          await canvas.evaluate((node: HTMLCanvasElement) => {
            const ctx = node.getContext("2d")!;
            return ctx.getImageData(
              Math.floor(node.width / 2),
              Math.floor(node.height / 2),
              1,
              1,
            ).data[3];
          }),
        ).toBeGreaterThan(0);
        // The outer orbit in letterAnimation is ice blue, even after the
        // detached canvas has been resized and its native paint state reset.
        const blueOrbit = await canvas.evaluate((node: HTMLCanvasElement) => {
          const angle = (-21 * Math.PI) / 180;
          const x = Math.round(
            node.width * (0.5 + (284 / 640) * Math.cos(angle)),
          );
          const y = Math.round(
            node.height * (0.5 + (284 / 640) * Math.sin(angle)),
          );
          const pixels = node
            .getContext("2d")!
            .getImageData(x - 2, y - 2, 5, 5).data;
          for (let i = 0; i < pixels.length; i += 4) {
            if (
              pixels[i + 3] > 128 &&
              pixels[i + 2] > 200 &&
              pixels[i + 1] > 135
            )
              return true;
          }
          return false;
        });
        expect(blueOrbit).toBe(true);
        await expect(
          dialog.locator(".home-letter__title, .home-letter__cta"),
        ).toHaveCount(0);
        const box = await visibleBox(canvas);
        expect(
          Math.abs(box.width - Math.min(viewport.width, viewport.height * 0.9)),
        ).toBeLessThan(2);
        expect(Math.abs(box.height - box.width)).toBeLessThan(2);
        expect(
          Math.abs(box.x + box.width / 2 - viewport.width / 2),
        ).toBeLessThan(1);
        expect(
          Math.abs(box.y + box.height / 2 - viewport.height / 2),
        ).toBeLessThan(1);
        expect(
          await canvas.evaluate(
            (node) => (node as HTMLCanvasElement).width / node.clientWidth,
          ),
        ).toBeLessThanOrEqual(2.01);
        await snapshot("pure");
        await canvas.click();
        await expect(dialog).toHaveAttribute("data-pure-lottie", "true");
        await page.mouse.click(12, viewport.height - 24);
        await expect(dialog.locator(".home-letter__title")).toHaveText(
          mixed.title,
        );
        await expectQueue(dialog, 2, 2);
        await expect(dialog.locator(".home-letter__cta")).toBeInViewport();
        await snapshot("mixed");
        expect(downloads).toBe(1);
        await page.mouse.click(12, viewport.height - 24);
        await page.keyboard.press("Escape");
        await dialog.getByRole("button", { name: mixed.buttonText }).click();
        await expect(page).toHaveURL(/\/rewards$/);
        await expect
          .poll(() => receipts.map((item) => item.action))
          .toEqual(["dismiss", "cta"]);
      });

      test(`${theme} 弱网显示星环，强制信准备完成后只允许确认`, async ({
        page,
      }, info) => {
        const reduced = theme === "light";
        await page.emulateMedia({
          colorScheme: theme,
          reducedMotion: reduced ? "reduce" : "no-preference",
        });
        const receipts = await mockHomeLetters(page, [
          { ...immersive, dismissible: false },
        ]);
        let release!: () => void;
        const gate = new Promise<void>((resolve) => {
          release = resolve;
        });
        let downloads = 0;
        await page.route(immersive.heroUrl, async (route) => {
          downloads++;
          await gate;
          await fulfillJson(route, letterAnimation());
        });
        await login(page);
        await expect.poll(() => downloads).toBe(1);
        const dialog = page.getByRole("dialog", { name: immersive.title });
        await expect(dialog).toHaveCount(0);
        const loading = dialog.getByRole("status");
        await expect(loading).toContainText("正在加载动效");
        const ring = loading.locator(".star-ring-loader__orbit");
        await expect(ring).toHaveCSS(
          "animation-name",
          reduced ? "none" : "star-ring-orbit",
        );
        const close = dialog.getByRole("button", { name: /跳过等待/ });
        await expect(close).toBeInViewport();
        await expect(close).toBeEnabled();
        const closeBox = await visibleBox(close);
        expect(closeBox.width).toBeGreaterThanOrEqual(44);
        expect(closeBox.height).toBeGreaterThanOrEqual(44);
        expect(closeBox.y + closeBox.height).toBeLessThan(90);
        expect(viewport.width - closeBox.x).toBeLessThan(90);
        await expect(page.locator(".home-letter-overlay")).toHaveCSS(
          "color-scheme",
          theme,
        );
        await capture(page, info, `${theme}-loading`);
        release();
        const hero = dialog.locator('.home-letter__lottie[data-ready="true"]');
        await expect(hero.locator("canvas")).toBeVisible();
        await expect(hero).toHaveCSS("opacity", "1");
        await expect(loading).toHaveCount(0);
        await expect(close).toHaveCount(0);
        await page.keyboard.press("Escape");
        await expect(dialog).toBeVisible();
        expect(downloads).toBe(1);
        expect(receipts).toHaveLength(0);
        await dialog.getByRole("button", { name: "确认" }).click();
        await expect
          .poll(() => receipts.map((item) => item.action))
          .toEqual(["cta"]);
      });
    }
  });
}

test("强制信加载中点关闭会中止传输，下一封正常展示且仅回执下一封", async ({
  page,
}) => {
  // Keep a real response body open. Only the browser can cancel this stream.
  let downloads = 0;
  let disconnected = false;
  const server = createServer((_request, response) => {
    downloads++;
    response.writeHead(200, {
      "Access-Control-Allow-Origin": "*",
      "Content-Type": "application/json",
    });
    response.write('{"layers":[');
    response.once("close", () => {
      disconnected = true;
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("本地动效服务未启动");
    const next = makeHomeLetter({ id: "next", title: "下一封来信" });
    const receipts = await mockHomeLetters(page, [
      {
        ...immersive,
        dismissible: false,
        heroUrl: `http://127.0.0.1:${address.port}/slow.json`,
      },
      next,
    ]);
    await login(page);
    const dialog = page.getByRole("dialog", { name: immersive.title });
    await expect(dialog.getByRole("status")).toContainText("正在加载动效");
    await expectQueue(dialog, 1, 2);
    expect(downloads).toBe(1);
    expect(disconnected).toBe(false);
    await dialog.getByRole("button", { name: "跳过等待，关闭首页信" }).click();
    await expect.poll(() => disconnected).toBe(true);
    const following = page.getByRole("dialog", { name: next.title });
    await expectQueue(following, 2, 2);
    expect(receipts).toHaveLength(0);
    await following.getByRole("button", { name: next.buttonText }).click();
    await expect(following).toHaveCount(0);
    await expect
      .poll(() => receipts.map(({ letterId, action }) => [letterId, action]))
      .toEqual([[next.id, "cta"]]);
    expect(downloads).toBe(1);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});

test("横屏 10 MiB 动效保留确认入口，下一封无海报时加载失败仍可阅读和退出", async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const letters = [
    {
      ...immersive,
      heroUrl: "/wide.json",
      dismissible: false,
      themeMode: "dark" as const,
    },
    { ...immersive, id: "broken", title: "冬夜来信", heroUrl: "/broken.json" },
  ];
  const receipts = await mockHomeLetters(page, letters);
  await page.route("**/wide.json", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify(letterAnimation(640, 360)).padEnd(10 * 1024 * 1024),
    }),
  );
  await page.route("**/broken.json", (route) => route.fulfill({ status: 404 }));
  await login(page);
  const dialog = page.locator(".home-letter");
  const canvas = dialog.locator(
    '.home-letter__lottie[data-ready="true"] canvas',
  );
  await expect(canvas).toBeVisible();
  await expect(page.locator(".home-letter-overlay")).toHaveCSS(
    "color-scheme",
    "dark",
  );
  const box = await visibleBox(canvas);
  expect(Math.abs(box.width / box.height - 16 / 9)).toBeLessThan(0.01);
  expect(Math.abs(box.y + box.height / 2 - 195)).toBeLessThan(1);
  await expect(dialog.getByRole("button", { name: "确认" })).toBeInViewport();
  await dialog.getByRole("button", { name: "确认" }).click();
  await expect(dialog.getByRole("status")).toContainText("冬夜来信");
  await expect(dialog.getByText("动效暂时无法播放")).toBeInViewport();
  await dialog.getByRole("button", { name: "关闭首页信" }).click();
  await expect
    .poll(() => receipts.map((item) => item.action))
    .toEqual(["cta", "dismiss"]);
});

test("隔离首页信预览不抢焦点，不外跳、不回执，隐藏时释放媒体", async ({
  page,
}) => {
  const { send, frame, verify } = await editorPreviewHost(
    page,
    320,
    "home_letter",
  );
  await page.route(immersive.heroUrl, (route) =>
    fulfillJson(route, letterAnimation(360, 640)),
  );
  await page.evaluate(() =>
    document.body.appendChild(document.createElement("input")).focus(),
  );
  const draft = {
    kind: "home_letter",
    value: { ...immersive, actionUrl: "https://example.test/result" },
  } as const;
  await send(draft, 0, "dark", "queued");
  const canvas = frame.locator(
    '.home-letter__lottie[data-ready="true"] canvas',
  );
  await expect(canvas).toBeVisible();
  await expect(page.locator("input")).toBeFocused();
  await expectQueue(frame.getByRole("dialog"), 1, 3);
  const rect = await visibleBox(canvas);
  const viewport = await visibleBox(page.locator("iframe"));
  expect(Math.abs(rect.width / rect.height - 9 / 16)).toBeLessThan(0.01);
  expect(
    Math.abs(rect.y + rect.height / 2 - viewport.y - viewport.height / 2),
  ).toBeLessThan(1);
  await canvas.evaluate((element) =>
    element.setAttribute("data-running", "true"),
  );
  await send(
    { ...draft, value: { ...draft.value, title: "实时修改标题" } },
    0,
    "light",
    "queued",
  );
  await expect(frame.getByRole("dialog")).toHaveAccessibleName("实时修改标题");
  await expect(canvas).toHaveAttribute("data-running", "true");
  await send(draft, 0, "light", "queued", true);
  await expect(canvas).toHaveCount(0);
  await send(draft, 0, "light", "single");
  await expect(canvas).toBeVisible();
  await frame.getByRole("button", { name: "确认" }).click();
  await expect(frame.getByRole("status")).toContainText(
    "已模拟跳转至 https://example.test/result",
  );
  await frame.getByRole("button", { name: "重新弹出预览" }).click();
  await frame.getByRole("button", { name: "关闭首页信" }).click();
  await expect(frame.getByRole("status")).toHaveText("已模拟关闭首页信");
  expect(page.context().pages()).toHaveLength(1);
  await verify();
});
