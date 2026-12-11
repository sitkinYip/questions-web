import { expect, test, type Page } from "@playwright/test";
import { mockStarwardApi, enterGame } from "@e2e/fixtures";

const videoUrl = "https://assets.example/automatic-clue.webm";
// Silent two-second VP8 clip, so Chromium can emit a real ended event offline.
const videoBody = Buffer.from(
  "GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAJCEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHYTbuMU6uEElTDZ1OsggElTbuMU6uEHFO7a1OsggIs7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsirXsYMPQkBNgI1MYXZmNjIuMTIuMTAxV0GNTGF2ZjYyLjEyLjEwMUSJiECfQAAAAAAAFlSua8iuAQAAAAAAAD/XgQFzxYhkBbIuvK4fupyBACK1nIN1bmSIgQCGhVZfVlA4g4EBI+ODhB3NZQDgkLCBILqBIJqBAlWwhFW5gQESVMNn/HNzoGPAgGfImkWjh0VOQ09ERVJEh41MYXZmNjIuMTIuMTAxc3PWY8CLY8WIZAWyLryuH7pnyKFFo4dFTkNPREVSRIeUTGF2YzYyLjI4LjEwMSBsaWJ2cHhnyKFFo4hEVVJBVElPTkSHkzAwOjAwOjAyLjAwMDAwMDAwMAAfQ7Z1QIDngQCjtoEAAICQAgCdASogACAAAEcIhYWIhYSIAgICdaoCB/kV3mD+/q4sf+cS/kj9Au7P/uOwN13iAKOVgQH0ALEBAAUQrAAYABhYL/QACHAAo5WBA+gAsQEABRCsABgAGFgv9AAIcACjlYEF3ACxAQAFEKwAGAAYWC/0AAhwABxTu2uRu4+zgQC3iveBAfGCAabwgQM=",
  "base64",
);

async function submitCorrectAnswer(page: Page) {
  await page.getByPlaceholder("输入你的答案").fill("星辰大海");
  await page.getByRole("button", { name: "提交答案" }).click();
  const burst = page.getByRole("dialog", { name: "回答正确" });
  await expect(burst).toBeVisible();
  return burst;
}

async function mockAutomaticVideo(page: Page, automaticImageUrl?: string) {
  await mockStarwardApi(page, {
    autoClue: true,
    automaticVideoUrl: videoUrl,
    automaticImageUrl,
    settledAutoNext: true,
  });
  await page.route(videoUrl, (route) =>
    route.fulfill({ contentType: "video/webm", body: videoBody }),
  );
}

test("next question scrolls into view after an autoplay clue closes", async ({
  page,
}) => {
  await mockStarwardApi(page, { autoNext: true, autoClue: true });
  await enterGame(page);
  const burst = await submitCorrectAnswer(page);
  await expect(burst.getByRole("button", { name: "继续" })).toBeVisible();
  await expect(burst).toHaveAccessibleDescription("即将播放线索");
  await expect(burst.locator(".sw-burst__lifeline")).toHaveCSS(
    "animation-duration",
    "1.8s",
  );
  await expect(
    page.getByRole("dialog", { name: "星辰组合真相" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "关闭线索" }).click();
  await expect(
    page.getByRole("heading", { name: "守门人的选择" }),
  ).toBeVisible();
  await expect(page.locator(".quest-card")).toBeFocused();
});

for (const closeWith of ["timer", "button", "backdrop", "Escape"] as const) {
  test(`finishing the burst by ${closeWith} plays the clue queue before advancing`, async ({
    page,
  }) => {
    const imageUrl =
      closeWith === "timer"
        ? "https://assets.example/automatic-clue.svg"
        : undefined;
    await mockAutomaticVideo(page, imageUrl);
    await enterGame(page);
    const burst = await submitCorrectAnswer(page);
    const videoDialog = page.getByRole("dialog", { name: "视频播放器" });
    const textDialog = page.getByRole("dialog", { name: "星辰组合真相" });
    const next = page.getByRole("heading", { name: "守门人的选择" });
    await expect(videoDialog).toHaveCount(0);
    await expect(textDialog).toHaveCount(0);
    const action = burst.getByRole("button", { name: "继续", exact: true });
    await expect(action).toBeVisible();
    if (closeWith === "button") await action.click();
    if (closeWith === "backdrop")
      await burst.click({ position: { x: 12, y: 12 } });
    if (closeWith === "Escape") await page.keyboard.press("Escape");

    await expect(videoDialog).toBeVisible();
    await expect(burst).toHaveCount(0);
    await expect(videoDialog.locator("video")).toHaveAttribute("src", videoUrl);
    await expect(next).toHaveCount(0);
    await expect(textDialog).toBeVisible();
    await expect(videoDialog).not.toBeVisible();
    await expect(next).toHaveCount(0);
    await textDialog.getByRole("button", { name: "关闭线索" }).click();
    if (imageUrl) {
      const imageDialog = page.getByRole("dialog", { name: "图片预览" });
      await expect(imageDialog.getByRole("img")).toHaveAttribute(
        "src",
        imageUrl,
      );
      await expect(next).toHaveCount(0);
      await imageDialog.getByRole("button", { name: "关闭媒体预览" }).click();
    }
    await expect(next).toBeVisible();
  });
}

test("closing an autoplay video mid-play keeps later clues and cancels auto-next", async ({
  page,
}) => {
  await mockAutomaticVideo(page);
  await enterGame(page);
  const burst = await submitCorrectAnswer(page);
  await burst.getByRole("button", { name: "继续" }).click();
  const videoDialog = page.getByRole("dialog", { name: "视频播放器" });
  const video = videoDialog.locator("video");
  // Slow this clip so we can prove it is playing and close before its natural end.
  await video.evaluate((element: HTMLVideoElement) => {
    element.playbackRate = 0.25;
  });
  await expect
    .poll(() =>
      video.evaluate((element: HTMLVideoElement) => element.currentTime),
    )
    .toBeGreaterThan(0);
  const textDialog = page.getByRole("dialog", { name: "星辰组合真相" });
  await expect(textDialog).toHaveCount(0);
  await videoDialog.getByRole("button", { name: "关闭媒体预览" }).click();
  await expect(textDialog).toBeVisible();
  await textDialog.getByRole("button", { name: "关闭线索" }).click();
  await expect(textDialog).not.toBeVisible();
  await expect(page.getByRole("heading", { name: "星辰之门" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "守门人的选择" })).toHaveCount(
    0,
  );
  await expect(page.getByRole("button", { name: "前往下一题" })).toBeEnabled();
});

for (const closeWith of ["timer", "Escape"] as const) {
  test(`finishing the burst by ${closeWith} plays the clue but honors settled autoNext false`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await mockStarwardApi(page, {
      autoClue: true,
      autoNext: true,
      settledAutoNext: false,
    });
    await enterGame(page);
    const burst = await submitCorrectAnswer(page);
    await expect(burst.getByRole("button", { name: "继续" })).toBeVisible();
    await expect(burst.locator(".sw-burst__lifeline")).toHaveCSS(
      "animation-name",
      "none",
    );
    if (closeWith === "Escape") await page.keyboard.press("Escape");

    const clue = page.getByRole("dialog", { name: "星辰组合真相" });
    await expect(clue).toBeVisible();
    await expect(burst).toHaveCount(0);
    await clue.getByRole("button", { name: "关闭线索" }).click();
    await expect(clue).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "星辰之门" })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "守门人的选择" }),
    ).toHaveCount(0);
  });
}

for (const closeWith of ["timer", "button", "backdrop", "Escape"] as const) {
  test(`handles ${closeWith} when the burst auto-advances without clues`, async ({
    page,
  }) => {
    await page.clock.install();
    await mockStarwardApi(page, { settledAutoNext: true });
    await enterGame(page);
    const burst = await submitCorrectAnswer(page);
    await expect(burst).toHaveAccessibleDescription("正在跳转下一题");
    await expect(burst.locator(".sw-burst__lifeline")).toHaveCSS(
      "animation-duration",
      "1.5s",
    );
    if (closeWith === "timer") await page.clock.fastForward(1500);
    if (closeWith === "button")
      await burst.getByRole("button", { name: "下一题", exact: true }).click();
    if (closeWith === "backdrop")
      await burst.click({ position: { x: 12, y: 12 } });
    if (closeWith === "Escape") await page.keyboard.press("Escape");
    await expect(burst).toHaveCount(0);
    await page.clock.fastForward(1500);

    const next = page.getByRole("heading", { name: "守门人的选择" });
    if (closeWith === "backdrop" || closeWith === "Escape") {
      await expect(
        page.getByRole("heading", { name: "星辰之门" }),
      ).toBeVisible();
      await expect(next).toHaveCount(0);
    } else {
      await expect(next).toBeVisible();
    }
  });
}

test("active tab stays visible and completed questions remain swipeable", async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mockStarwardApi(page, { count: 10 });
  await enterGame(page);
  for (let index = 0; index < 5; index++) {
    await page.getByPlaceholder("输入你的答案").fill("星辰大海");
    await page.getByRole("button", { name: "提交答案" }).click();
    await page.getByRole("button", { name: "下一题", exact: true }).click();
    // Let the original delayed card positioning finish before typing again.
    await expect(page.locator(".quest-card")).toBeFocused();
  }
  await expect(
    page.getByRole("heading", { name: "导航测试第 6 题" }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page.locator(".quest-nav button.is-active").evaluate((tab) => {
        const box = tab.getBoundingClientRect(),
          parent = tab.parentElement!.getBoundingClientRect();
        return box.left >= parent.left - 1 && box.right <= parent.right + 1;
      }),
    )
    .toBe(true);
  await expect(page.locator(".quest-card")).toBeFocused();
  const box = await page.locator(".quest-meta").boundingBox();
  if (!box) throw new Error("Swipe target is missing");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 90, box.y + box.height / 2, {
    steps: 5,
  });
  await page.mouse.up();
  await expect(
    page.getByRole("heading", { name: "导航测试第 5 题" }),
  ).toBeVisible();
});
