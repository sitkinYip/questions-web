import { expect, test, type Locator } from "@playwright/test";
import { fulfillJson, login, mockStarwardApi } from "./fixtures";
import { visibleBox } from "./layout-assertions";

const coverMeta = {
  badge: "松风寄语与山海手记".repeat(8),
  seal: "𠮷光海岸邮局",
  footer: "寄自远方的灯塔与群岛".repeat(8),
  lead: "潮水把远方的思念送到了你的窗前。".repeat(8),
  route: "海角灯塔 · 远洋航线 · 亲启".repeat(8),
  stampCenter: "LIGHTHOUSE EXPRESS",
  stampBottom: "海岛来信专递",
};

async function expectPostmarkFits(stamp: Locator) {
  const lines = stamp.locator("text");
  await expect(lines).toHaveText([
    coverMeta.seal,
    coverMeta.stampCenter,
    coverMeta.stampBottom,
  ]);
  const radii = await lines.evaluateAll((elements) =>
    elements.map((element) => {
      const { x, y, width, height } = (element as SVGTextElement).getBBox();
      return Math.hypot(
        Math.max(40 - x, x + width - 40),
        Math.max(40 - y, y + height - 40),
      );
    }),
  );
  expect(Math.max(...radii)).toBeLessThanOrEqual(26);
}

for (const variant of ["celadon", "postmark"] as const) {
  test(`${variant} 长文案不遮挡封面装饰和启封按钮，展卷后印记保持一致`, async ({
    page,
  }) => {
    await mockStarwardApi(page);
    await page.route(
      "**/api/questions/v1/assignments/assignment1/narratives/cover",
      (route) =>
        fulfillJson(route, {
          id: "cover",
          kind: "letter",
          title: "海风捎来的信",
          payload: {
            variant,
            coverMeta,
            hintText: "",
            description: "写在潮水漫过礁石之前",
            paragraphs: [
              { content: "展信好。" },
              {
                content:
                  "灯塔亮起的时候，渔船正一艘艘地靠岸。我把今天捡到的贝壳也放进了信封。",
              },
              { content: "海角的朋友", align: "bottom" },
            ],
          },
        }),
    );
    await page.emulateMedia({ reducedMotion: "reduce" });
    await login(page, "/play/assignment1/content/cover");
    const cover = page.locator(".letter-cover");
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 1366, height: 820 },
    ]) {
      await page.setViewportSize(viewport);
      for (const colorScheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme });
        await expect(page.locator("html")).toHaveAttribute(
          "data-theme",
          colorScheme,
        );
        await expect(cover).toBeInViewport({ ratio: 1 });
        const hint = await visibleBox(cover.locator(".letter-cover-hint"));
        const note = cover.locator(".letter-cover-note");
        await expect(note).toHaveText(coverMeta.footer);
        await expect(note).toHaveCSS("text-overflow", "ellipsis");
        const footer = await visibleBox(note);
        if (variant === "celadon") {
          expect(hint.x + hint.width).toBeLessThan(footer.x);
          await expect(cover.locator(".letter-celadon-slip > span")).toHaveText(
            coverMeta.badge,
          );
          await expect(cover.locator(".letter-celadon-seal")).toHaveText("𠮷");
          const slip = await visibleBox(cover.locator(".letter-celadon-slip"));
          const seal = await visibleBox(cover.locator(".letter-celadon-seal"));
          expect(slip.y + slip.height).toBeLessThan(seal.y);
        } else {
          expect(footer.x + footer.width).toBeLessThan(hint.x);
          const lead = page.locator(".letter-postal-lead");
          await expect(lead).toHaveText(coverMeta.lead);
          await expect(lead).toHaveCSS("text-overflow", "ellipsis");
          await expect(lead).toBeInViewport({ ratio: 1 });
          const stamp = cover.locator(".letter-postmark-seal");
          const mark = await visibleBox(stamp);
          const routeLines = cover.locator(".letter-postal-route > span");
          await expect(routeLines).toHaveText([
            coverMeta.badge,
            coverMeta.route,
          ]);
          for (const line of await routeLines.all()) {
            const box = await visibleBox(line);
            expect(box.x + box.width).toBeLessThan(mark.x);
          }
          await expectPostmarkFits(stamp);
        }
        const shots = process.env.LETTER_COVER_SHOTS;
        const name = `${shots}/${variant}-${viewport.width}-${colorScheme}`;
        if (shots) await page.screenshot({ path: `${name}-cover.png` });
        await cover.click();
        await page.getByRole("button", { name: "显示全文" }).click();
        const header = page.locator(".letter-paper-current header");
        if (variant === "celadon") {
          await expect(header.locator(".letter-celadon-seal")).toHaveText("𠮷");
        } else {
          await expectPostmarkFits(header.locator(".letter-postmark-seal"));
        }
        if (shots) await page.screenshot({ path: `${name}-reader.png` });
        await page.getByRole("button", { name: "收起信件" }).click();
      }
    }
  });
}
