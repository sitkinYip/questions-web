import { expect, test } from "@playwright/test";
import type { GameMinigameSubmitInput } from "@/api/game.contracts";
import { uiCopy } from "@/config/ui-copy";
import { enterGame, fulfillJson, mockStarwardApi } from "./fixtures";

const copy = uiCopy.minigame;

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1366, height: 820 },
]) {
  for (const colorScheme of ["dark", "light"] as const) {
    const inGameCooldown = colorScheme === "dark";
    test(`小游戏冷却与复玩 ${viewport.width}px ${colorScheme}`, async ({
      page,
      baseURL,
    }, testInfo) => {
      test.setTimeout(45_000);
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme });
      const gamePort =
        process.env.E2E_MINIGAME_PORT ??
        String(Number(new URL(baseURL!).port) + 1);
      const entryUrl = `http://127.0.0.1:${gamePort}/minigames/star-trail/0000000001/index.html`;
      const { assignment, player } = await mockStarwardApi(page);
      const [level, next] = assignment.levels;
      const question = {
        id: "minigame-question",
        kind: "minigame" as const,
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
          entryUrl,
          slug: "star-trail",
          versionHash: "0000000001",
          judgeMode: "result" as const,
          minScore: null,
          bgmPolicy: "pause_host" as const,
          orientation: "any" as const,
          allowReplay: true,
          actionLabel: "",
          gameConfig: { inGameCooldown },
        },
      };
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
      const capture = async (stage: string) => {
        const path = testInfo.outputPath(
          `${viewport.width}-${colorScheme}-${stage}.png`,
        );
        await page.screenshot({ path });
        await testInfo.attach(stage, { path, contentType: "image/png" });
      };
      await enterGame(page);
      await expect(page.locator("html")).toHaveAttribute(
        "data-theme",
        colorScheme,
      );
      const launch = page.getByRole("button", { name: copy.startChallenge });
      const frame = page.frameLocator(`iframe[src="${entryUrl}"]`);
      const star = (n: number) =>
        frame.getByRole("button", { name: copy.demoStar(n) });
      await expect(page.locator(".quest-card")).toHaveCSS("opacity", "1");
      await capture("题卡");
      await launch.click();
      await expect(star(1)).toBeEnabled();
      await expect(frame.locator("html")).toHaveAttribute(
        "data-theme",
        colorScheme,
      );
      await capture("挑战");
      await star(1).focus();
      await page.keyboard.press("Escape");
      const confirm = page.getByRole("region", { name: copy.confirmExit });
      await expect(confirm).toBeVisible();
      await capture("退出确认");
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
      await capture("冷却");
      if (!inGameCooldown) await launch.click();
      await expect(star(2)).toBeEnabled();
      for (const n of [2, 1, 3]) await star(n).click();
      const burst = page.getByRole("dialog", { name: copy.completed });
      await expect(burst).toBeVisible();
      await expect(burst).toContainText(`+${level.xp} EXP`);
      await capture("经验结算");
      await page.keyboard.press("Escape");
      await expect(page.locator(".minigame-record")).toContainText(
        `${copy.completed} · ${copy.previewPassed}`,
      );
      await expect(page.locator(".minigame-record")).toContainText(
        copy.score(100),
      );
      await capture("战绩");
      const replay = page.getByRole("button", { name: copy.replay });
      await replay.click();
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
    });
  }
}
