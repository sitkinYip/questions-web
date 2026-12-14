import { expect, test } from "@playwright/test";
import { fulfillJson, login, mockStarwardApi } from "@e2e/fixtures";
import { visibleBox } from "@e2e/layout-assertions";
import { makeNotifications } from "@/test/game-fixtures";
import type { SessionClueArchiveDetail } from "@/api/game.contracts";

function combination(
  assignmentId: string,
  sessionTitle: string,
  clueId: string,
  title: string,
): SessionClueArchiveDetail {
  const unlockedAt = "2026-11-25T10:00:00.000Z";
  return {
    item: {
      id: assignmentId,
      assignmentId,
      sessionTitle,
      clueId,
      title,
      unlockedAt,
    },
    clue: {
      id: clueId,
      source: "session",
      definitionId: clueId,
      question: "",
      sessionLevel: "",
      trigger: "session_completed",
      kind: "text",
      position: 1,
      narrative: "",
      autoPlay: false,
      unlockedAt,
      content: {
        title,
        text: "把上一题的坐标和最后一题的星图叠在一起。",
        url: "",
        imageUrls: [],
        buttonText: "收起线索",
      },
    },
  };
}

test("star letters collect unlocked narratives and return to their mailbox tab", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { assignment } = await mockStarwardApi(page, { completed: true });
  let assignmentReads = 0;
  await page.route("**/api/questions/v1/assignments/assignment1", (route) => {
    assignmentReads++;
    return route.fallback();
  });
  assignment.completionTarget = { kind: "narrative", id: "letter1" };
  assignment.clues = [
    {
      id: "blessing",
      source: "session",
      definitionId: "blessing",
      trigger: "session_completed",
      question: "",
      sessionLevel: "",
      kind: "bless",
      position: 0,
      narrative: "bless1",
      autoPlay: false,
      content: {
        title: "星海的祝福",
        text: "这一程的星光",
        url: "",
        imageUrls: [],
        buttonText: "打开",
      },
      unlockedAt: new Date().toISOString(),
    },
  ];
  await login(page, "/notifications");
  await page.getByRole("tab", { name: "星海信笺", exact: true }).click();
  const rows = page.locator(".mailbox-row");
  await expect(rows).toHaveCount(2);
  await expect(page.getByRole("button", { name: "来信操作" })).toHaveCount(0);
  const finale = rows.filter({ hasText: "旅途终章" });
  await expect(finale.locator(".mailbox-row__title")).toHaveText(
    assignment.title,
  );
  await expect(finale.locator(".mailbox-row__summary")).toHaveCount(0);
  const [first, second] = await rows.evaluateAll((cards) =>
    cards.map((card) => {
      const { top, bottom } = card.getBoundingClientRect();
      return { top, bottom };
    }),
  );
  expect(second.top - first.bottom).toBeCloseTo(12, 0);
  await page.getByRole("button", { name: /星海的祝福/ }).click();
  await expect(page).toHaveURL(/\/content\/bless1$/);
  const back = page.getByRole("link", { name: "返回冒险" });
  await expect(back).toHaveAttribute("href", "/notifications?tab=stars");
  await back.click();
  await expect(
    page.getByRole("tab", { name: "星海信笺", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("button", { name: /星海的祝福/ })).toBeVisible();
  expect(assignmentReads).toBe(0);
});

test("session clue pages keep the server cursor, retry a failed next page, and open a fresh read-only detail", async ({
  page,
}) => {
  await page.clock.install();
  await mockStarwardApi(page, { notifications: true });
  const north = combination("north", "北岸旅程", "north-clue", "观测塔线索");
  const south = combination("south", "南岸旅程", "south-clue", "灯塔线索");
  const next = "next+/ opaque%";
  const cursors: (string | null)[] = [];
  let nextAttempts = 0;
  let detailReads = 0;
  let writes = 0;
  await page.route("**/api/questions/v1/mailbox/archive?*", (route) => {
    const { searchParams } = new URL(route.request().url());
    if (searchParams.get("category") !== "session_clues")
      return route.fallback();
    expect(searchParams.get("limit")).toBe("24");
    expect(route.request().headers().authorization).toBe("ui-test-token");
    const cursor = searchParams.get("cursor");
    cursors.push(cursor);
    if (cursor === null)
      return fulfillJson(route, {
        category: "session_clues",
        items: [north.item],
        nextCursor: next,
      });
    expect(cursor).toBe(next);
    if (++nextAttempts === 1)
      return fulfillJson(
        route,
        { error: { code: "FAILED", message: "暂时无法读取下一页" } },
        503,
      );
    return fulfillJson(route, {
      category: "session_clues",
      items: [north.item, south.item],
      nextCursor: null,
    });
  });
  await page.route(
    "**/api/questions/v1/mailbox/session-clues/south",
    (route) => {
      detailReads++;
      expect(route.request().method()).toBe("GET");
      expect(route.request().headers().authorization).toBe("ui-test-token");
      return fulfillJson(route, south);
    },
  );
  page.on("request", (req) => {
    if (
      req.method() === "POST" &&
      /\/(?:read(?:-all)?|start|answers)$/.test(new URL(req.url()).pathname)
    )
      writes++;
  });
  await login(page, "/notifications");
  await expect(page.getByRole("tab", { name: /旅途来信/ })).toBeVisible();
  expect(cursors).toEqual([]);
  await page.getByRole("tab", { name: "场次线索", exact: true }).click();
  await expect(page).toHaveURL(/\/notifications\?tab=clues$/);
  const archive = page.getByRole("tabpanel", { name: "场次线索" });
  await expect(archive.locator(".mailbox-row__title")).toHaveText(["北岸旅程"]);
  await expect(archive.locator(".mailbox-row__unread")).toHaveCount(0);
  await expect(archive.getByRole("button", { name: "来信操作" })).toHaveCount(
    0,
  );
  expect(detailReads).toBe(0);
  expect(cursors).toEqual([null]);
  await archive.getByRole("button", { name: "加载更多" }).click();
  await expect(archive.getByRole("alert")).toContainText("暂时无法读取下一页");
  await expect(archive.locator(".mailbox-row__title")).toHaveText(["北岸旅程"]);
  expect(cursors).toEqual([null, next]);
  await archive.getByRole("button", { name: "重新尝试" }).click();
  await expect(archive.locator(".mailbox-row__title")).toHaveText([
    "北岸旅程",
    "南岸旅程",
  ]);
  await expect(archive.getByRole("button", { name: "加载更多" })).toHaveCount(
    0,
  );

  const row = archive.getByRole("button", { name: /南岸旅程/ });
  await row.click();
  const dialog = page.getByRole("dialog", { name: "灯塔线索" });
  await expect(dialog).toContainText(south.clue.content.text);
  await expect(dialog.getByText("该本场线索会保留在当前会话中。")).toHaveCount(
    0,
  );
  await expect(dialog.locator(".multi-clue-content")).toBeVisible();
  await dialog.getByRole("button", { name: "收起线索" }).click();
  await expect(dialog).toHaveCount(0);
  await row.click();
  await expect(dialog).toBeVisible();
  expect(detailReads).toBe(2);
  expect(writes).toBe(0);

  await dialog.getByRole("button", { name: "收起线索" }).click();
  await expect(dialog).toHaveCount(0);
  await page.clock.fastForward(6000);
  await page.evaluate(() => {
    window.dispatchEvent(new Event("offline"));
    window.dispatchEvent(new Event("online"));
    window.dispatchEvent(new Event("visibilitychange"));
  });
  await page.getByRole("tab", { name: "星海信笺" }).click();
  await expect(page.getByRole("tabpanel", { name: "星海信笺" })).toBeVisible();
  expect(cursors).toEqual([null, next, next]);
  await page.getByRole("tab", { name: "场次线索" }).click();
  await expect(archive.locator(".mailbox-row__title")).toHaveText(["北岸旅程"]);
  expect(cursors).toEqual([null, next, next, null]);
});

test("a changed or revoked session clue refreshes the archive without displaying stale private content", async ({
  page,
}, testInfo) => {
  await mockStarwardApi(page);
  const previous = combination("north", "北岸旅程", "old", "旧线索");
  const replacement = combination("north", "北岸旅程", "new", "新线索");
  const extra = combination("south", "第二页场次", "extra", "第二页线索");
  const cursors: (string | null)[] = [];
  let listed: SessionClueArchiveDetail | null = previous;
  let updates = 0;
  await page.route("**/api/questions/v1/mailbox/archive?*", (route) => {
    const { searchParams } = new URL(route.request().url());
    if (searchParams.get("category") !== "session_clues")
      return route.fallback();
    const cursor = searchParams.get("cursor");
    cursors.push(cursor);
    return fulfillJson(route, {
      category: "session_clues",
      items: cursor ? [extra.item] : listed ? [listed.item] : [],
      nextCursor: !cursor && listed === previous ? "second-page" : null,
    });
  });
  await page.route(
    "**/api/questions/v1/mailbox/session-clues/north",
    (route) => {
      updates++;
      if (updates === 1) {
        listed = replacement;
        return fulfillJson(route, replacement);
      }
      listed = null;
      return fulfillJson(
        route,
        { error: { code: "NOT_FOUND", message: "已撤回" } },
        404,
      );
    },
  );
  await login(page, "/notifications");
  await page.getByRole("tab", { name: "场次线索" }).click();
  await page.getByRole("button", { name: "加载更多" }).click();
  await expect(page.getByRole("button", { name: /第二页场次/ })).toBeVisible();
  await page.getByRole("button", { name: /北岸旅程.*旧线索/ }).click();
  await expect(page.getByRole("alert")).toContainText("本场线索已更新");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /北岸旅程.*旧线索/ }),
  ).toHaveCount(0);
  await expect(page.getByRole("button", { name: /第二页场次/ })).toHaveCount(0);
  expect(cursors).toEqual([null, "second-page", null]);
  await page.getByRole("button", { name: /北岸旅程.*新线索/ }).click();
  await expect(page.getByRole("alert")).toContainText("暂时无法查看");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("还没有可回看的场次线索")).toBeVisible();
  expect(cursors).toEqual([null, "second-page", null, null]);
  await page.screenshot({
    path: testInfo.outputPath("session-clues-empty.png"),
  });
});

test("journey read actions and earlier errors stay off the session-clue tab", async ({
  page,
}) => {
  await mockStarwardApi(page, { notifications: true });
  await page.route("**/api/questions/v1/notifications/read-all", (route) =>
    fulfillJson(
      route,
      { error: { code: "FAILED", message: "清空未读失败" } },
      400,
    ),
  );
  await login(page, "/notifications");
  const clearUnread = page.getByRole("button", { name: "清空未读" });
  const earlierError = page.getByText("清空未读失败", { exact: true });
  await clearUnread.click();
  await expect(earlierError).toBeVisible();
  await page.getByRole("tab", { name: "星海信笺" }).click();
  await expect(clearUnread).toBeVisible();
  await expect(earlierError).toBeVisible();
  await page.getByRole("tab", { name: "场次线索" }).click();
  await expect(clearUnread).toHaveCount(0);
  await expect(earlierError).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "旅途来信 · 1" })).toBeVisible();
  await page.getByRole("tab", { name: "旅途来信 · 1" }).click();
  await expect(clearUnread).toBeVisible();
  await expect(earlierError).toBeVisible();
});

test("a pending combination read cannot open after another account takes over", async ({
  page,
}) => {
  const { player } = await mockStarwardApi(page);
  const first = combination(
    "first",
    "只属于第一个账号的场次",
    "private",
    "第一份私密线索",
  );
  const second = { ...player, id: "playerbob", account: "bob" };
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/questions/v1/me", (route) =>
    fulfillJson(
      route,
      route.request().headers().authorization === "bob-test-token"
        ? second
        : player,
    ),
  );
  await page.route("**/api/questions/v1/mailbox/archive?*", (route) =>
    fulfillJson(route, {
      category: "session_clues",
      items:
        route.request().headers().authorization === "bob-test-token"
          ? []
          : [first.item],
      nextCursor: null,
    }),
  );
  await page.route(
    "**/api/questions/v1/mailbox/session-clues/first",
    async (route) => {
      await held;
      await fulfillJson(route, first).catch(() => {});
    },
  );
  await login(page, "/notifications");
  await page.getByRole("tab", { name: "场次线索" }).click();
  const request = page.waitForRequest(
    "**/api/questions/v1/mailbox/session-clues/first",
  );
  await page.getByRole("button", { name: /只属于第一个账号的场次/ }).click();
  await request;
  try {
    await page.evaluate(
      (nextAuth) => {
        const key = "starward:v2:auth";
        const newValue = JSON.stringify(nextAuth);
        localStorage.setItem(key, newValue);
        window.dispatchEvent(new StorageEvent("storage", { key, newValue }));
      },
      { playerId: second.id, token: "bob-test-token" },
    );
    await expect(page.getByText("还没有可回看的场次线索")).toBeVisible();
  } finally {
    release();
  }
  await expect(
    page.getByRole("button", { name: /只属于第一个账号的场次/ }),
  ).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1366, height: 820 },
]) {
  test(`session clue archive matches the mailbox layout in both themes at ${viewport.width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await mockStarwardApi(page);
    const north = combination("north", "北岸旅程", "north-clue", "观测塔线索");
    const south = combination("south", "南岸旅程", "south-clue", "灯塔线索");
    await page.route("**/api/questions/v1/mailbox/archive?*", (route) =>
      fulfillJson(route, {
        category: "session_clues",
        items: [north.item, south.item],
        nextCursor: null,
      }),
    );
    await page.route(
      "**/api/questions/v1/mailbox/session-clues/north",
      (route) => fulfillJson(route, north),
    );
    await login(page, "/notifications");
    await expect(page.getByRole("heading", { name: "来信" })).toBeVisible();
    for (const theme of ["light", "dark"]) {
      await page.goto(`/notifications?tab=clues&theme=${theme}`);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      const tabs = page.getByRole("tablist");
      await expect(tabs.getByRole("tab")).toHaveCount(3);
      const tab = tabs.getByRole("tab", { name: "场次线索" });
      await expect(tab).toHaveAttribute("aria-selected", "true");
      const bar = await visibleBox(tabs);
      const segment = await visibleBox(tab);
      const thumb = await visibleBox(tabs.locator(".game-segment__thumb"));
      expect(segment.x + segment.width).toBeLessThan(bar.x + bar.width);
      expect(thumb.x).toBeCloseTo(segment.x, 0);
      expect(thumb.width).toBeCloseTo(segment.width, 0);
      const archive = page.getByRole("tabpanel", { name: "场次线索" });
      const rows = archive.locator(".mailbox-row");
      await expect(rows).toHaveCount(2);
      await expect(rows.first()).toHaveCSS("border-radius", "24px");
      const first = await visibleBox(rows.first());
      const second = await visibleBox(rows.nth(1));
      expect(second.y - first.y - first.height).toBeCloseTo(12, 0);
      await page.screenshot({
        path: testInfo.outputPath(`archive-${theme}.png`),
        animations: "disabled",
      });
      await rows.first().getByRole("button").click();
      const dialog = page.getByRole("dialog", { name: "观测塔线索" });
      await expect(dialog).toBeVisible();
      await page.screenshot({
        path: testInfo.outputPath(`combination-${theme}.png`),
        animations: "disabled",
      });
    }
  });
}

test("journey letters are separate cards in both themes and support touch acceptance", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  await mockStarwardApi(page);
  const notes = makeNotifications();
  notes[0].content = "这是一封很长的来信。".repeat(200);
  let reads = 0;
  await page.route("**/api/questions/v1/notifications", (route) =>
    fulfillJson(route, { items: notes }),
  );
  await page.route(
    "**/api/questions/v1/notifications/preview-note/read",
    (route) => {
      reads++;
      notes[0].readAt = new Date().toISOString();
      return fulfillJson(route, {});
    },
  );
  await login(page, "/notifications");
  const rows = page
    .getByRole("tabpanel", { name: /旅途来信/ })
    .locator(".mailbox-row");
  const row = rows.first();
  await expect(row).toBeVisible();
  for (const theme of ["light", "dark"]) {
    await page.goto(`/notifications?theme=${theme}`);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expect(rows).toHaveCount(notes.length);
    await expect(row).toHaveAttribute("data-read", "false");
    await expect(row).toHaveCSS("border-radius", "24px");
    const first = await visibleBox(row);
    const second = await visibleBox(rows.nth(1));
    expect(first.height).toBeLessThan(160);
    expect(second.y - first.y - first.height).toBeCloseTo(12, 0);
    await page.screenshot({
      path: `/tmp/questions-mailbox-${theme}.png`,
      animations: "disabled",
    });
  }
  const target = row.locator(".mailbox-row__open");
  await target.dispatchEvent("pointerdown", {
    pointerType: "touch",
    clientX: 290,
    clientY: 50,
  });
  await target.dispatchEvent("pointermove", {
    pointerType: "touch",
    clientX: 110,
    clientY: 53,
  });
  await target.dispatchEvent("pointerup", {
    pointerType: "touch",
    clientX: 110,
    clientY: 53,
  });
  await expect(row).toHaveAttribute("data-revealed", "true");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(reads).toBe(0);
  await row.getByRole("button", { name: "收下", exact: true }).click();
  await expect(row).toHaveAttribute("data-read", "true");
  expect(reads).toBe(1);
  await target.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "关闭信件", exact: true }),
  ).toBeVisible();
  await context.close();
});

test("a newly received letter updates the bottom badge and its toast opens the inbox without marking it read", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockStarwardApi(page);
  const notes = makeNotifications().map((note) => ({
    ...note,
    readAt: note.sentAt,
  }));
  let receipts = 0;
  await page.route("**/api/questions/v1/notifications", (route) =>
    fulfillJson(route, { items: notes }),
  );
  await page.route("**/api/questions/v1/notifications/*/read", (route) => {
    receipts++;
    return fulfillJson(route, {});
  });
  await login(page);
  const nav = page.getByRole("navigation", { name: "冒险导航" });
  const mailbox = nav.getByRole("link", { name: "来信", exact: true });
  await expect(page.getByRole("heading", { name: "启程" })).toBeVisible();
  await expect(mailbox.locator(".game-navigation__unread")).toHaveCount(0);
  const added = {
    ...notes[0],
    id: "brand-new-letter",
    title: "新的远方来信",
    readAt: "",
  };
  notes.push(added);
  const toast = page
    .getByRole("listitem")
    .filter({ hasText: "有新的旅途来信" });
  await expect(toast).toBeVisible({ timeout: 10000 });
  await expect(mailbox.locator(".game-navigation__unread")).toHaveText("1");
  await toast
    .getByRole("button", { name: /有新的旅途来信.*你有 1 封未读来信/ })
    .click();
  await expect(page).toHaveURL(/\/notifications$/);
  await expect(
    page.locator(".mailbox-row").filter({ hasText: "新的远方来信" }),
  ).toHaveAttribute("data-read", "false");
  expect(receipts).toBe(0);
});

test("mailbox list summaries render rich highlights without leaking raw markers", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { assignment } = await mockStarwardApi(page, { completed: true });
  assignment.clues = [
    {
      id: "mystery-letter",
      source: "session",
      definitionId: "mystery-letter",
      trigger: "session_completed",
      question: "",
      sessionLevel: "",
      kind: "letter",
      position: 0,
      narrative: "letter1",
      autoPlay: false,
      content: {
        title: "神秘来信",
        text: "[[似乎很重要]]\n请到达((目的地||https://example.com))取出柜子的东西后再看{{/pic.png}}",
        url: "",
        imageUrls: [],
        buttonText: "打开",
      },
      unlockedAt: new Date().toISOString(),
    },
  ];
  await page.route("**/api/questions/v1/notifications", (route) =>
    fulfillJson(route, {
      items: [
        {
          ...makeNotifications()[0],
          id: "rich-journey-note",
          title: "旅途重要提醒",
          content:
            "出发前请留意\n[[星门开启时间]] ((查看攻略||/profile)) {{/map.png}}",
        },
      ],
    }),
  );

  await login(page, "/notifications");

  const journeyRow = page
    .locator(".mailbox-row")
    .filter({ hasText: "旅途重要提醒" });
  const journeySummary = journeyRow.locator(".mailbox-row__summary");
  await expect(journeySummary).toBeVisible();
  await expect(journeySummary.locator("mark")).toHaveText("星门开启时间");
  await expect(journeySummary).toContainText(
    "出发前请留意 星门开启时间 查看攻略",
  );
  await expect(journeySummary).not.toContainText("[[");
  await expect(journeySummary.locator("a, img, video")).toHaveCount(0);

  await page.getByRole("tab", { name: "星海信笺", exact: true }).click();
  const starRow = page.locator(".mailbox-row").filter({ hasText: "神秘来信" });
  const starSummary = starRow.locator(".mailbox-row__summary");
  await expect(starSummary).toBeVisible();
  const starMark = starSummary.locator("mark");
  await expect(starMark).toHaveText("似乎很重要");
  await expect(starSummary.locator("br")).toHaveCount(1);
  await expect(starSummary).toContainText("请到达目的地取出柜子的东西后再看");
  await expect(starSummary).not.toContainText("[[");
  await expect(starSummary.locator("a, img, video")).toHaveCount(0);
  const markBg = await starMark.evaluate(
    (node) => getComputedStyle(node).backgroundColor,
  );
  expect(markBg).not.toBe("rgba(0, 0, 0, 0)");
});
