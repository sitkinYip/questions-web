import { expect, test, type Page } from "@playwright/test";
import type { GameHomeLetter, HomeLetterAckResult } from "@/api/game.contracts";
import { makeHomeLetter } from "@/test/game-fixtures";
import { fulfillJson, login, mockStarwardApi } from "./fixtures";

async function mockHomeLetters(page: Page, items: GameHomeLetter[]) {
  const { assignment } = await mockStarwardApi(page);
  const receipts: Array<{
    letterId: string;
    action: HomeLetterAckResult["lastAction"];
    requestId: string;
  }> = [];
  await page.route("**/api/questions/v1/home", (route) =>
    fulfillJson(route, {
      assignments: { items: [assignment] },
      rewards: { items: [] },
      notifications: { items: [] },
      homeLetters: { items },
    }),
  );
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
  }) => {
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
    await expect(welcome.getByText("1 / 3")).toBeVisible();
    await expect(
      welcome.getByRole("link", { name: "星旅指南" }),
    ).toHaveAttribute("href", "/notifications");
    await expect(welcome.locator("mark")).toHaveText("第一场星轨启程");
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
    await expect(invitation.getByText("2 / 3")).toBeVisible();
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
    await expect(announcement.getByText("3 / 3")).toHaveCSS(
      "font-variant-numeric",
      "tabular-nums",
    );
    await expect(announcement.locator(".home-letter__hero")).toHaveCount(0);
    await expect(announcement.locator("mark")).toHaveText([
      "星穹琉璃",
      "晨雾画报",
      "星轨鎏金",
    ]);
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
      actionUrl: "/collections",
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
