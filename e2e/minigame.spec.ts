import { copyFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import type {
  GameMinigameSubmitInput,
  GameQuestion,
} from "@/api/game.contracts";
import { uiCopy } from "@/config/ui-copy";
import { enterGame, fulfillJson, mockStarwardApi } from "./fixtures";
import { visibleBox } from "./layout-assertions";

const copy = uiCopy.minigame;
const shotsDir = process.env.E2E_MINIGAME_SHOTS_DIR;

function minigameQuestion(
  baseURL: string,
  gameConfig: Record<string, unknown>,
) {
  const gamePort =
    process.env.E2E_MINIGAME_PORT ?? String(Number(new URL(baseURL).port) + 1);
  return {
    id: "minigame-question",
    kind: "minigame",
    title: copy.demoTitle,
    placeholder: "",
    options: [],
    content: [
      {
        text: copy.demoPrompt,
        hint: "",
        imageUrl: "",
        imageUrls: [],
        videoUrl: "",
      },
    ],
    minigame: {
      entryUrl: `http://127.0.0.1:${gamePort}/minigames/star-trail/0000000001/index.html`,
      slug: "star-trail",
      versionHash: "0000000001",
      judgeMode: "result",
      minScore: null,
      bgmPolicy: "pause_host",
      orientation: "landscape",
      allowReplay: true,
      actionLabel: "",
      gameConfig,
    },
  } satisfies GameQuestion;
}

async function capture(
  page: Page,
  testInfo: TestInfo,
  stage: string,
  filename: string,
  exportShot = false,
) {
  const path = testInfo.outputPath(filename);
  await page.screenshot({ path });
  await testInfo.attach(stage, { path, contentType: "image/png" });
  if (shotsDir && exportShot) {
    await mkdir(shotsDir, { recursive: true });
    await copyFile(path, join(shotsDir, filename));
  }
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1366, height: 820 },
]) {
  for (const colorScheme of ["dark", "light"] as const) {
    const inGameCooldown = colorScheme === "dark";
    const mobile = viewport.width === 390;
    test(`小游戏冷却与复玩 ${viewport.width}px ${colorScheme}`, async ({
      page,
      baseURL,
    }, testInfo) => {
      test.setTimeout(45_000);
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme });
      const question = minigameQuestion(baseURL!, { inGameCooldown });
      const { entryUrl } = question.minigame;
      const { assignment, player } = await mockStarwardApi(page);
      const [level, next] = assignment.levels;
      level.hasPenalty = true;
      const starts: string[] = [];
      const submissions: Array<{
        requestId: string;
        minigame: GameMinigameSubmitInput;
      }> = [];
      let ticket = "";
      await page.route("**/assignments/assignment1/start", (route) => {
        assignment.startedAt = new Date().toISOString();
        assignment.status = "active";
        level.question = question;
        return fulfillJson(route, assignment);
      });
      await page.route("**/assignments/assignment1/minigame/start", (route) => {
        const body = route.request().postDataJSON();
        expect(body.sessionLevelId).toBe(level.id);
        starts.push(body.requestId);
        ticket = `ticket-${starts.length}`;
        const time = new Date().toISOString();
        return fulfillJson(route, {
          mode: "play",
          attemptToken: ticket,
          startedAt: time,
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
          serverTime: time,
        });
      });
      await page.route("**/assignments/assignment1/answers", (route) => {
        const body = route.request().postDataJSON();
        expect(body.sessionLevelId).toBe(level.id);
        expect(body.minigame.attemptToken).toBe(ticket);
        expect(body.answer).toBeUndefined();
        submissions.push(body);
        const time = new Date().toISOString();
        assignment.serverTime = time;
        if (body.minigame.outcome === "failed") {
          level.wrongCount++;
          level.cooldownUntil = new Date(Date.now() + 3_500).toISOString();
          ticket = "ticket-rotated";
          return fulfillJson(route, {
            result: "incorrect",
            xpDelta: 0,
            rewardIds: [],
            assignment,
            player,
            nextAttemptToken: ticket,
          });
        }
        level.completedAt = time;
        level.cooldownUntil = "";
        level.lastSubmissionMeta = {
          ...body.minigame,
          stats: body.minigame.stats ?? null,
        };
        next.question = {
          ...question,
          id: "next-question",
          kind: "text",
          title: "下一站",
          minigame: null,
        };
        assignment.completedLevels = 1;
        assignment.currentIndex = 1;
        player.totalXp += level.xp;
        return fulfillJson(route, {
          result: "correct",
          xpDelta: level.xp,
          rewardIds: [],
          assignment,
          player,
        });
      });
      const captureStage = (stage: string, exportShot = false) =>
        capture(
          page,
          testInfo,
          stage,
          `${viewport.width}-${colorScheme}-${stage}.png`,
          exportShot,
        );
      await enterGame(page);
      await expect(page.locator("html")).toHaveAttribute(
        "data-theme",
        colorScheme,
      );
      const dock = page.locator(
        mobile
          ? ".quest-layout > .quest-input-dock"
          : ".desktop-question-column > .quest-inline-dock",
      );
      const buttons = dock.locator(".minigame-dock > button");
      const reading = page.locator(
        mobile ? ".quest-card" : ".desktop-question__reading",
      );
      const launch = dock.getByRole("button", { name: copy.startChallenge });
      const frame = page.frameLocator(`iframe[src="${entryUrl}"]`);
      const star = (n: number) =>
        frame.getByRole("button", { name: copy.demoStar(n) });
      const hint = page
        .getByRole("status")
        .filter({ hasText: copy.landscapeHint });
      await expect(page.locator(".quest-card")).toHaveCSS("opacity", "1");
      await expect(buttons).toHaveCount(1);
      await expect(launch).toHaveCSS("height", "50px");
      await expect(dock).toHaveCSS("position", mobile ? "fixed" : "relative");
      await captureStage("题卡", true);
      await launch.click();
      await expect(star(1)).toBeEnabled();
      await expect(frame.locator("html")).toHaveAttribute(
        "data-theme",
        colorScheme,
      );
      if (mobile) {
        await expect(hint).toBeVisible();
        await captureStage("横屏提示", true);
        await page.setViewportSize({ width: 844, height: 390 });
        await expect(hint).toHaveCount(0);
        await page.setViewportSize(viewport);
        await expect(hint).toBeVisible();
      } else {
        await expect(hint).toHaveCount(0);
      }
      await captureStage("挑战");
      await star(1).focus();
      await page.keyboard.press("Escape");
      const confirm = page.getByRole("region", { name: copy.confirmExit });
      await expect(confirm).toBeVisible();
      await captureStage("退出确认");
      await confirm.getByRole("button", { name: copy.continue }).click();
      await star(1).click();
      if (inGameCooldown) {
        await expect(frame.getByRole("status")).toContainText(/秒后可挑战/);
        await expect(star(1)).toBeDisabled();
      } else {
        await expect(page.locator("iframe")).toHaveCount(0);
        await expect(page.getByRole("timer")).toBeVisible();
        await expect(
          page.getByRole("button", { name: /秒后可挑战/ }),
        ).toBeDisabled();
      }
      await captureStage("冷却");
      if (!inGameCooldown) await launch.click();
      await expect(star(2)).toBeEnabled();
      for (const n of [2, 1, 3]) await star(n).click();
      const burst = page.getByRole("dialog", { name: copy.completed });
      await expect(burst).toBeVisible();
      await expect(burst).toContainText(`+${level.xp} EXP`);
      await captureStage("经验结算");
      await page.keyboard.press("Escape");
      const record = reading.locator(".minigame-record");
      await expect(
        record.getByText(copy.completed, { exact: true }),
      ).toBeVisible();
      await expect(
        record.getByRole("heading", { name: copy.previewPassed }),
      ).toBeVisible();
      await expect(
        record.getByText(copy.scoreLabel, { exact: true }),
      ).toBeVisible();
      await expect(
        record.getByText(copy.durationLabel, { exact: true }),
      ).toBeVisible();
      const metrics = record.getByRole("definition");
      await expect(metrics.nth(0)).toHaveText(copy.score(100));
      const durationMs = submissions.at(-1)?.minigame.durationMs;
      expect(durationMs).toEqual(expect.any(Number));
      const seconds = (durationMs! / 1000).toLocaleString("zh-CN", {
        maximumFractionDigits: 1,
      });
      await expect(metrics.nth(1)).toHaveText(copy.duration(seconds));
      await expect(dock.locator(".minigame-record")).toHaveCount(0);
      await expect(buttons).toHaveCount(2);
      const replay = dock.getByRole("button", { name: copy.replay });
      const nextButton = dock.getByRole("button", {
        name: uiCopy.questAnswerForm.next,
      });
      await expect(replay).toHaveCSS("height", "50px");
      await expect(nextButton).toHaveCSS("height", "50px");
      const replayBox = await visibleBox(replay);
      const nextBox = await visibleBox(nextButton);
      expect(replayBox.x + replayBox.width).toBeLessThan(nextBox.x);
      expect(Math.abs(replayBox.y - nextBox.y)).toBeLessThan(5);
      await captureStage("战绩", true);
      await replay.click();
      if (mobile) {
        await hint
          .getByRole("button", { name: copy.dismissLandscapeHint })
          .click();
        await expect(hint).toHaveCount(0);
      }
      for (const n of [2, 1, 3]) await star(n).click();
      await expect(page.locator("iframe")).toHaveCount(0);
      await expect(burst).toHaveCount(0);
      await expect(replay).toBeFocused();
      expect(starts).toHaveLength(inGameCooldown ? 1 : 2);
      expect(submissions.map(({ minigame }) => minigame.attemptToken)).toEqual([
        "ticket-1",
        inGameCooldown ? "ticket-rotated" : "ticket-2",
      ]);
      expect(player.totalXp).toBe(level.xp);
      await nextButton.click();
      await expect(page.getByRole("heading", { name: "下一站" })).toBeVisible();
    });

    test(`小游戏接管退出 ${viewport.width}px ${colorScheme}`, async ({
      page,
      baseURL,
    }, testInfo) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme });
      const question = minigameQuestion(baseURL!, { customExit: true });
      const { entryUrl } = question.minigame;
      const { assignment } = await mockStarwardApi(page);
      const [level] = assignment.levels;
      await page.route("**/assignments/assignment1/start", (route) => {
        assignment.startedAt = new Date().toISOString();
        assignment.status = "active";
        level.question = question;
        return fulfillJson(route, assignment);
      });
      await page.route("**/assignments/assignment1/minigame/start", (route) => {
        expect(route.request().postDataJSON().sessionLevelId).toBe(level.id);
        const time = new Date().toISOString();
        return fulfillJson(route, {
          mode: "play",
          attemptToken: "ticket-exit",
          startedAt: time,
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
          serverTime: time,
        });
      });
      const captureStage = (stage: string) =>
        capture(
          page,
          testInfo,
          stage,
          `${viewport.width}-${colorScheme}-${stage}.png`,
          true,
        );
      await enterGame(page);
      await expect(page).toHaveURL(/\/play\/assignment1$/);
      await expect(page.locator("html")).toHaveAttribute(
        "data-theme",
        colorScheme,
      );
      const launch = page.getByRole("button", { name: copy.startChallenge });
      const frame = page.frameLocator(`iframe[src="${entryUrl}"]`);
      const hostExit = page.locator(".minigame-exit");
      const gameExit = frame.getByRole("button", {
        name: `${copy.exit}${copy.label}`,
      });

      let allowFrame!: () => void;
      const waitingForFrame = new Promise<void>((resolve) => {
        allowFrame = resolve;
      });
      await page.route(entryUrl, async (route) => {
        await waitingForFrame;
        await route.continue();
      });
      try {
        await launch.click();
        await expect(hostExit).toBeVisible();
        await expect(page.getByText(copy.loading)).toBeVisible();
      } finally {
        allowFrame();
      }
      await expect(frame.locator("html")).toHaveAttribute(
        "data-theme",
        colorScheme,
      );
      await expect(gameExit).toBeVisible();
      await expect(hostExit).toHaveCount(0);
      await captureStage("游戏自绘退出");

      await gameExit.click();
      const confirm = page.getByRole("region", { name: copy.confirmExit });
      await expect(
        confirm.getByRole("heading", { name: copy.confirmExit }),
      ).toBeVisible();
      await expect(frame.locator("#exit")).toHaveAttribute(
        "data-outcome",
        "confirm_shown",
      );
      await captureStage("宿主退出确认");
      await confirm.getByRole("button", { name: copy.continue }).click();
      await expect(confirm).toHaveCount(0);
      await expect(page.locator(".minigame-stage")).toBeFocused();
      await gameExit.click();
      await confirm.getByRole("button", { name: copy.exit }).click();
      await expect(page.locator("iframe")).toHaveCount(0);
      await expect(page.locator(".quest-card")).toBeVisible();
      await expect(launch).toBeFocused();
    });
  }
}
