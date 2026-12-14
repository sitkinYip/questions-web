import { expect, test } from "@playwright/test";
import { fulfillJson, login, mockStarwardApi } from "@e2e/fixtures";
import { makeRewards } from "@/test/game-fixtures";

test.use({ timezoneId: "America/Los_Angeles" });
const instant = "2026-12-14T00:30:00Z";
const custom = { mode: "custom", date: "2026-03-17" } as const;
const hidden = { mode: "hidden" } as const;

for (const width of [390, 1366]) {
  for (const theme of ["light", "dark"] as const) {
    test(`calendar dates and hidden rows · ${width} · ${theme}`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 820 });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      const capture = async (name: string) => {
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await page.screenshot({
          path: testInfo.outputPath(`${name}-${width}-${theme}.png`),
          animations: "disabled",
        });
      };
      await mockStarwardApi(page);
      await page.route("**/api/questions/v1/mailbox/archive?*", (route) => {
        const category = new URL(route.request().url()).searchParams.get(
          "category",
        );
        const items = [custom, hidden, undefined].map((dateDisplay, i) => {
          const sessionTitle = ["春日漫步", "月光小径", "海边的灯塔"][i];
          const common = {
            id: `a${i}:c${i}`,
            assignmentId: `a${i}`,
            sessionTitle,
            dateDisplay,
          };
          return category === "star_letters"
            ? {
                ...common,
                contentId: `c${i}`,
                title: ["第一封信", "旅途终章", "给未来的你"][i],
                description: i === 1 ? sessionTitle : "还记得那天的风吗？",
                origin: i === 1 ? "finale" : "grant",
                sentAt: instant,
              }
            : {
                ...common,
                clueId: `c${i}`,
                title: i === 1 ? sessionTitle : "最后一条线索",
                unlockedAt: instant,
              };
        });
        return fulfillJson(route, { category, items, nextCursor: null });
      });
      const gift = makeRewards()[1];
      await page.route("**/api/questions/v1/rewards", (route) =>
        fulfillJson(route, {
          items: [
            { ...gift, dateDisplay: custom },
            {
              ...gift,
              id: "hidden",
              dateDisplay: hidden,
              snapshot: { ...gift.snapshot, name: "春日徽章" },
            },
          ],
        }),
      );
      await login(page, "/notifications");
      for (const name of ["星海信笺", "场次线索"]) {
        await page.getByRole("tab", { name, exact: true }).click();
        const panel = page.getByRole("tabpanel", { name });
        await expect(panel.locator("time")).toHaveCount(2);
        await expect(panel.locator("time").first()).toHaveText("2026年3月17日");
        await expect(panel.locator("time").last()).toHaveAttribute(
          "datetime",
          instant,
        );
        const row = panel.getByRole("button", { name: /月光小径/ });
        await expect(row.locator("time")).toHaveCount(0);
        if (name === "星海信笺") await expect(row).toContainText("旅途终章");
        else await expect(row.locator(".mailbox-row__meta")).toHaveCount(0);
        await capture(name === "星海信笺" ? "stars" : "clues");
      }
      await page.goto("/rewards");
      await page.getByRole("tab", { name: "已领", exact: true }).click();
      await page.getByRole("button", { name: "查看远航手记详情" }).click();
      const sheet = page.getByRole("dialog");
      await expect(sheet.locator("time")).toHaveText("2026年3月17日");
      await capture("gift");
      await page.getByRole("button", { name: "关闭远航手记" }).click();
      await page.getByRole("button", { name: "查看春日徽章详情" }).click();
      await expect(sheet).toContainText("春日徽章");
      await expect(sheet.locator("time")).toHaveCount(0);
      await expect(sheet).not.toContainText("领取于");
      await capture("hidden");
    });
  }
}
