import { expect, test } from "@playwright/test";
import { fulfillJson, mockStarwardApi, enterGame, login } from "@e2e/fixtures";

test("single assignment settles on the server and survives reload", async ({
  page,
}) => {
  await mockStarwardApi(page, { single: true });
  await enterGame(page);
  await expect(page.getByRole("navigation", { name: "题目导航" })).toHaveCount(
    0,
  );
  await expect(
    page.locator(".session-header").getByLabel("答题进度"),
  ).toHaveText("0/1已完成");
  await expect(page.getByPlaceholder("输入你的答案")).toHaveClass(
    /answer-input-bar__field/,
  );
  await expect(
    page.locator(".quest-card > .quest-card-chrome > i"),
  ).toHaveCount(4);
  await expect(
    page.locator(".game-section-heading, .game-header, .game-finish"),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "查看题目图片 1" }).click();
  await expect(page.getByRole("dialog", { name: "图片预览" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByPlaceholder("输入你的答案").fill("星辰，大海");
  await page.getByRole("button", { name: "提交答案" }).click();
  const burst = page.getByRole("dialog", { name: "全部完成" });
  await expect(burst).toBeVisible();
  await expect(burst).toContainText("+50 EXP");
  await burst.getByRole("button", { name: "继续" }).click();
  await expect(burst).toHaveCount(0);
  await expect(
    page.getByText("全部题目已经完成。", { exact: true }),
  ).toBeVisible();
  const feedback = page.locator(".quest-card").getByRole("status");
  await expect(feedback).toHaveAttribute("aria-live", "polite");
  await expect(feedback).toHaveAttribute("aria-atomic", "true");
  await expect(feedback.locator(".sr-only")).toHaveText("验证通过");
  await expect(feedback.locator(".feedback__lifeline")).toHaveCount(0);
  await expect(
    page.getByRole("dialog", { name: "组合谜题全部破解" }),
  ).toHaveCount(0);
  await page.reload();
  await expect(page.getByPlaceholder("输入你的答案")).toBeDisabled();
  await expect(page.getByLabel("答题进度")).toHaveText("1/1已完成");
  await expect(page.locator(".quest-card .feedback")).toHaveCount(0);
});

test("multi-question assignment unlocks sequentially", async ({ page }) => {
  await mockStarwardApi(page);
  await enterGame(page);
  await expect(page.getByRole("button", { name: /02/ })).toBeDisabled();
  await page.getByPlaceholder("输入你的答案").fill("星辰大海");
  await page.getByRole("button", { name: "提交答案" }).click();
  await expect(page.getByRole("dialog", { name: "回答正确" })).toContainText(
    "+50 EXP",
  );
  await page.getByRole("button", { name: "下一题", exact: true }).click();
  await page.getByRole("button", { name: "选择答案" }).click();
  await page.getByText("北极星", { exact: true }).click();
  await expect(page.locator(".choice-dock-popover")).toHaveCount(0);
  await expect(page.locator(".choice-dock-trigger")).toContainText("北极星");
  await page.getByRole("button", { name: "提交答案" }).click();
  await expect(
    page.getByRole("dialog", { name: "组合谜题全部破解" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "查看组合结果" }).click();
  await expect(page.getByText("本场线索已经解锁")).toBeVisible();
});

test("incorrect choice displays the server cooldown", async ({ page }) => {
  await mockStarwardApi(page);
  await enterGame(page);
  await page.getByPlaceholder("输入你的答案").fill("星辰大海");
  await page.getByRole("button", { name: "提交答案" }).click();
  await expect(page.getByRole("dialog", { name: "回答正确" })).toContainText(
    "+50 EXP",
  );
  await page.getByRole("button", { name: "下一题", exact: true }).click();
  await page.getByRole("button", { name: "选择答案" }).click();
  await page.getByText("月亮", { exact: true }).click();
  await expect(page.locator(".choice-dock-popover")).toHaveCount(0);
  await expect(page.locator(".choice-dock-trigger")).toContainText("月亮");
  await page.getByRole("button", { name: "提交答案" }).click();
  const timer = page.locator(".quest-card").getByRole("timer");
  await expect(timer).toBeInViewport({ ratio: 1 });
  await expect(page.locator(".quest-card")).toHaveAttribute(
    "data-lock-state",
    "cooldown",
  );
  await expect(page.locator(".quest-meta + .penalty-state")).toHaveCount(1);
  await expect(timer).toHaveText(/距离再次尝试还有 \d{2}:\d{2}/);
  await expect(timer).toHaveCSS("font-variant-numeric", "tabular-nums");
  await expect(timer.locator(".feedback__emblem")).toHaveAttribute(
    "aria-hidden",
    "true",
  );
  await expect(page.getByRole("button", { name: "提交答案" })).toBeDisabled();
});

test("a wrong answer without a penalty has a transient viewport announcement", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mockStarwardApi(page, { incorrectPenalty: "none" });
  await enterGame(page);
  await page.getByPlaceholder("输入你的答案").fill("流星");
  await page.getByRole("button", { name: "提交答案" }).click();

  const card = page.locator(".quest-card");
  const feedback = page.locator(".quest-notice");
  const capsule = feedback.locator(".quest-notice__capsule");
  await expect(feedback.locator(".quest-notice__message")).toHaveText(
    "答案不正确，可以继续尝试。",
  );
  await expect(feedback).toHaveAttribute("aria-live", "assertive");
  await expect(feedback).toHaveAttribute("aria-atomic", "true");
  await expect(feedback.locator(".sr-only")).toHaveText("验证未通过");
  await expect(capsule).toBeInViewport({ ratio: 1 });
  await expect(capsule).toHaveCSS("border-top-width", "1px");
  await expect(capsule).toHaveCSS("animation-name", "none");
  await expect(feedback.locator(".quest-notice__lifeline")).toHaveCSS(
    "animation-name",
    "none",
  );
  await expect(card.getByRole("status")).toHaveCount(0);
  await expect(card.getByRole("timer")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "提交答案" })).toBeEnabled();
  await expect(capsule).toHaveCount(0);
});

test("permanent locks retain their timer semantics and disable submissions", async ({
  page,
}) => {
  await mockStarwardApi(page, { incorrectPenalty: "locked" });
  await enterGame(page);
  await page.getByPlaceholder("输入你的答案").fill("流星");
  await page.getByRole("button", { name: "提交答案" }).click();

  const card = page.locator(".quest-card");
  const timer = card.getByRole("timer");
  await expect(timer).toHaveText("此题已永久锁定");
  await expect(card).toHaveAttribute("data-lock-state", "locked");
  await expect(card.locator(".quest-meta + .penalty-state")).toHaveCount(1);
  await expect(timer).toHaveAttribute("data-tone", "danger");
  await expect(timer.locator(".feedback__emblem")).toHaveAttribute(
    "aria-hidden",
    "true",
  );
  await expect(page.getByRole("button", { name: "提交答案" })).toBeDisabled();
  await expect(card.getByRole("status")).toHaveCount(0);
  await expect(timer).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: /返回题卡顶部/ })).toHaveCount(
    0,
  );
});

test("new players must change password; logout removes access to private pages", async ({
  page,
}) => {
  await mockStarwardApi(page, { mustChange: true });
  await login(page);
  await expect(page.getByRole("heading", { name: /修改/ })).toBeVisible();
  await page
    .getByLabel("当前密码", { exact: true })
    .fill("Ui-test-password-123");
  await page.getByLabel("新密码", { exact: true }).fill("New-password-123");
  await page.getByLabel("确认新密码", { exact: true }).fill("New-password-123");
  await page.getByRole("button", { name: /保存新密码/ }).click();
  await expect(page.getByRole("heading", { name: "启程" })).toBeVisible();
  await page.getByRole("link", { name: "打开护照" }).click();
  await page.getByRole("button", { name: "退出登录", exact: true }).click();
  await expect(page.getByLabel("登录账号", { exact: true })).toBeVisible();
  await page.goto("/play/assignment1");
  await expect(page.getByLabel("登录账号", { exact: true })).toBeVisible();
  await expect(page.getByText("星辰之门", { exact: true })).toHaveCount(0);
});

test("empty text, whitespace and unselected choices use the timed danger toast without an API attempt", async ({
  page,
}) => {
  await mockStarwardApi(page);
  let attempts = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/answers")) attempts++;
  });
  await enterGame(page);
  const guide = page.getByRole("button", { name: "知道了", exact: true });
  if (await guide.isVisible()) await guide.click();
  const submit = page.getByRole("button", { name: "提交答案" });
  await submit.click();
  const hint = page.locator(".quest-notice");
  await expect(hint).toContainText("请先输入或选择答案。");
  await expect(hint).toHaveAttribute("data-tone", "danger");
  await expect(hint).toHaveAttribute("role", "status");
  await expect(hint).toHaveAttribute("aria-live", "assertive");
  await expect(hint.locator(".sr-only")).toHaveText("验证未通过");
  await expect(hint.locator(".quest-notice__lifeline")).toHaveAttribute(
    "aria-hidden",
    "true",
  );
  await expect(page.getByPlaceholder("输入你的答案")).not.toHaveAttribute(
    "required",
  );
  await page.getByPlaceholder("输入你的答案").fill("   ");
  await submit.click();
  await expect(hint).toContainText("请先输入或选择答案。");
  expect(attempts).toBe(0);
  await page.getByPlaceholder("输入你的答案").fill("星辰大海");
  await submit.click();
  await page.getByRole("button", { name: "下一题", exact: true }).click();
  await submit.click();
  await expect(hint).toContainText("请先输入或选择答案。");
  expect(attempts).toBe(1);
  await expect(page.getByRole("timer")).toHaveCount(0);
});

test("the original combined-clue dialog and launcher survive a completed-session reload", async ({
  page,
}) => {
  await mockStarwardApi(page);
  await enterGame(page);
  await page.getByPlaceholder("输入你的答案").fill("星辰大海");
  await page.getByRole("button", { name: "提交答案" }).click();
  await expect(page.getByRole("dialog", { name: "回答正确" })).toContainText(
    "+50 EXP",
  );
  await page.getByRole("button", { name: "下一题", exact: true }).click();
  await page.getByRole("button", { name: "选择答案" }).click();
  await page.getByText("北极星", { exact: true }).click();
  await expect(page.locator(".choice-dock-popover")).toHaveCount(0);
  await expect(page.locator(".choice-dock-trigger")).toContainText("北极星");
  await page.getByRole("button", { name: "提交答案" }).click();
  await page.getByRole("button", { name: "查看组合结果" }).click();
  const combined = page.getByRole("dialog", { name: "星辰组合真相" });
  await expect(combined).toHaveClass(/multi-clue-dialog/);
  await combined.getByRole("button", { name: "收下线索" }).click();
  await page.reload();
  await page.getByRole("button", { name: "查看本场线索" }).click();
  await expect(combined).toBeVisible();
  await expect(page.locator(".quest-card .clue-panel")).toHaveCount(0);
});

test("the quest launcher contains unread letters only and receipt acknowledgement links to retained history", async ({
  page,
}) => {
  await mockStarwardApi(page, { single: true, notifications: true });
  const base = {
    content: "请到入口领取下一份线索。",
    popupTitle: "远方来信",
    buttonText: "收到消息",
    sentAt: "2026-11-19T00:00:00Z",
    assignmentId: "assignment1",
  };
  const notes = [
    { ...base, id: "note1", title: "来自工作人员的消息", readAt: "" },
    {
      ...base,
      id: "read-history",
      title: "已经收下的旧信",
      readAt: base.sentAt,
    },
  ];
  let receipts = 0;
  await page.route("**/api/questions/v1/notifications", (route) =>
    fulfillJson(route, { items: notes }),
  );
  await page.route("**/api/questions/v1/notifications/note1/read", (route) => {
    receipts++;
    notes[0].readAt = new Date().toISOString();
    return fulfillJson(route, { id: "note1", readAt: notes[0].readAt });
  });
  await enterGame(page);
  const modal = page.getByRole("dialog", { name: "远方来信" });
  await expect(modal).toBeVisible({ timeout: 10000 });
  await page.keyboard.press("Escape");
  await expect(modal).not.toBeVisible();
  expect(receipts).toBe(0);
  const launcher = page.getByRole("button", { name: "打开通知列表" });
  await expect(launcher).toHaveClass("notification-bell");
  await launcher.click();
  const archive = page.getByLabel("通知列表", { exact: true });
  await expect(archive).toHaveClass("notification-list");
  await expect(
    archive.getByRole("button", { name: /已经收下的旧信/ }),
  ).toHaveCount(0);
  await archive.getByRole("button", { name: /来自工作人员的消息/ }).click();
  await expect(modal).toContainText("请到入口领取下一份线索。");
  expect(receipts).toBe(0);
  await page.getByRole("button", { name: "收到消息", exact: true }).click();
  await expect(launcher).toHaveCount(0);
  const complete = page
    .getByRole("listitem")
    .filter({ hasText: "来信已全部读完" });
  await expect(complete).toContainText("已阅读的来信可在「来信」中查看。");
  expect(receipts).toBe(1);
  await complete.getByRole("button", { name: "查看来信", exact: true }).click();
  await expect(page).toHaveURL(/\/notifications$/);
  const history = page
    .locator(".mailbox-row")
    .filter({ hasText: "来自工作人员的消息" });
  await expect(history).toHaveAttribute("data-read", "true");
  await expect(page.locator(".mailbox-row")).toHaveCount(2);
  await page.getByRole("link", { name: "返回正在探索的场次" }).click();
  await expect(launcher).toHaveCount(0);
  expect(receipts).toBe(1);
});

test("an unread letter survives a failed receipt and a confirmed receipt survives a failed inbox refresh", async ({
  page,
}) => {
  await mockStarwardApi(page, { single: true, notifications: true });
  const note = {
    id: "note1",
    title: "需要确认的未读信",
    content: "确认成功后才能从未读移除。",
    popupTitle: "远方来信",
    buttonText: "收到消息",
    sentAt: "2026-11-19T00:00:00Z",
    readAt: "",
    assignmentId: "assignment1",
  };
  let rejectReceipt = true,
    accepted = 0;
  await page.route("**/api/questions/v1/notifications", (route) =>
    accepted
      ? fulfillJson(
          route,
          { error: { code: "TEST_UNAVAILABLE", message: "同步暂时不可用" } },
          503,
        )
      : fulfillJson(route, { items: [note] }),
  );
  await page.route("**/api/questions/v1/notifications/note1/read", (route) => {
    if (rejectReceipt)
      return fulfillJson(
        route,
        { error: { code: "TEST_UNAVAILABLE", message: "收信暂时失败" } },
        503,
      );
    accepted++;
    note.readAt = "2026-11-19T00:01:00Z";
    return fulfillJson(route, { id: note.id, readAt: note.readAt });
  });
  await enterGame(page);
  const modal = page.getByRole("dialog", { name: "远方来信" });
  await expect(modal).toBeVisible({ timeout: 10000 });
  await modal.getByRole("button", { name: "收到消息", exact: true }).click();
  await expect(modal.getByText("通知已读状态保存失败，请重试。")).toBeVisible();
  const receiptError = modal.locator("p.feedback[data-tone='danger']");
  await expect(receiptError).toHaveAttribute("role", "status");
  await expect(receiptError).toHaveCSS("font-size", "14px");
  await expect(receiptError).toHaveCSS("background-image", /linear-gradient/);
  expect(accepted).toBe(0);
  await expect(page.getByText("来信已全部读完", { exact: true })).toHaveCount(
    0,
  );
  rejectReceipt = false;
  await modal.getByRole("button", { name: "收到消息", exact: true }).click();
  await expect(page.getByText("来信已全部读完", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "打开通知列表" })).toHaveCount(
    0,
  );
  expect(accepted).toBe(1);
});
