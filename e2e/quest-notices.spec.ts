import { expect, test, type Page } from "@playwright/test";
import { fulfillJson, login, mockStarwardApi, questions } from "@e2e/fixtures";

async function enterLongQuestion(
  page: Page,
  incorrectPenalty?: "cooldown" | "locked",
) {
  const { assignment } = await mockStarwardApi(page, {
    single: true,
    incorrectPenalty,
  });
  const question = structuredClone(questions[0]);
  question.content[0].text = "沿着微光继续探索。\n\n".repeat(45);
  assignment.status = "active";
  assignment.startedAt = new Date().toISOString();
  assignment.levels[0].question = question;
  await login(page, "/play/assignment1");
  await expect(page.locator(".quest-card h1")).toBeInViewport({ ratio: 1 });
}

async function scrollPastQuestionHeader(page: Page, desktop: boolean) {
  if (desktop) {
    await page.locator(".desktop-question__reading").evaluate((pane) => {
      pane.scrollTop = pane.scrollHeight;
    });
  } else {
    await page.evaluate(() =>
      window.scrollTo(0, document.documentElement.scrollHeight),
    );
  }
  await expect(page.locator(".quest-card h1")).not.toBeInViewport();
}

for (const desktop of [false, true]) {
  test.describe(
    desktop ? "desktop quest notices" : "mobile quest notices",
    () => {
      test.use({
        viewport: desktop
          ? { width: 1366, height: 820 }
          : { width: 390, height: 844 },
      });

      test("empty submission at the end of a long question preserves input focus and sends zero requests", async ({
        page,
      }) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
        await enterLongQuestion(page);
        let attempts = 0;
        page.on("request", (request) => {
          if (request.url().endsWith("/answers")) attempts++;
        });
        if (!desktop) {
          await page.evaluate(() =>
            document.documentElement.style.setProperty(
              "--safe-area-top",
              "47px",
            ),
          );
        }
        await scrollPastQuestionHeader(page, desktop);

        const input = page.getByPlaceholder("输入你的答案");
        await expect(input).toBeInViewport({ ratio: 1 });
        await input.press("Enter");
        const viewport = page.locator(".quest-notice-viewport");
        const capsule = viewport.locator(".quest-notice__capsule");
        await expect(capsule).toContainText("请先输入或选择答案。");
        await expect(capsule).toBeInViewport({ ratio: 1 });
        await expect(viewport).toHaveCSS("position", "fixed");
        await expect(viewport).toHaveCSS("top", desktop ? "18px" : "59px");
        await expect(viewport).toHaveCSS("pointer-events", "none");
        await expect(capsule).toHaveCSS("pointer-events", "auto");
        await expect(
          page.locator(".quest-card").getByRole("status"),
        ).toHaveCount(0);
        await expect(input).toBeFocused();
        await page.keyboard.type("draft");
        await expect(input).toHaveValue("draft");
        await viewport.getByRole("button", { name: "关闭答题提示" }).click();
        await expect(capsule).toHaveCount(0);
        await expect(input).toBeFocused();
        expect(attempts).toBe(0);
      });

      for (const lockState of ["cooldown", "locked"] as const) {
        test(`${lockState} moves from the card header to a floating return control`, async ({
          page,
        }) => {
          await page.emulateMedia({ reducedMotion: "reduce" });
          await enterLongQuestion(page, lockState);
          const card = page.locator(".quest-card");
          const timer = card.getByRole("timer");
          const sticky = page.getByRole("button", { name: /返回题卡顶部/ });
          const submit = page.getByRole("button", { name: "提交答案" });
          const message =
            lockState === "cooldown"
              ? /^距离再次尝试还有 \d{2}:\d{2}$/
              : /^此题已永久锁定$/;

          await page.getByPlaceholder("输入你的答案").fill("流星");
          await submit.click();
          await expect(card).toHaveAttribute("data-lock-state", lockState);
          await expect(
            card.locator(".quest-meta + .penalty-state + h1"),
          ).toHaveCount(1);
          await expect(timer).toHaveText(message);
          await expect(timer).toBeInViewport({ ratio: 1 });
          await expect(sticky).toHaveCount(0);
          await expect(submit).toBeDisabled();
          await page.getByRole("button", { name: "关闭答题提示" }).click();

          await scrollPastQuestionHeader(page, desktop);
          await expect(timer).not.toBeInViewport();
          await expect(sticky).toHaveText(message);
          await expect(sticky).toHaveAttribute("data-lock-state", lockState);
          await expect(sticky).toHaveCSS(
            "font-variant-numeric",
            "tabular-nums",
          );
          await expect(sticky).toBeInViewport({ ratio: 1 });
          if (lockState === "cooldown") {
            const initial = await sticky.innerText();
            await expect(sticky).not.toHaveText(initial);
            await expect(sticky).toHaveText(message);
          }
          await sticky.click();
          await expect(timer).toBeInViewport({ ratio: 1 });
          await expect(sticky).toHaveCount(0);
          await expect(
            desktop ? card.locator(".desktop-question__reading") : card,
          ).toBeFocused();
        });
      }
    },
  );
}

test("a definitive answer rejection at the end of a long question stays in the viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await enterLongQuestion(page);
  const message = "这道题暂时无法提交，请联系游戏管理员。";
  let attempts = 0;
  await page.route("**/assignments/assignment1/answers", (route) => {
    attempts++;
    return fulfillJson(
      route,
      { error: { code: "INVALID_ANSWER", message } },
      422,
    );
  });
  await scrollPastQuestionHeader(page, false);
  const input = page.getByPlaceholder("输入你的答案");
  await input.fill("星辰大海");
  await input.press("Enter");
  const capsule = page.locator(".quest-notice__capsule");
  await expect(capsule).toContainText(message);
  await expect(capsule).toBeInViewport({ ratio: 1 });
  await expect(page.locator(".quest-notice__lifeline")).toHaveCSS(
    "animation-duration",
    "4.2s",
  );
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(attempts).toBe(1);
  await expect(capsule).toHaveCount(0);
});
