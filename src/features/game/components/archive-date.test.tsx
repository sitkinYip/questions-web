import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { gameRewardSchema, mailboxArchiveSchema } from "@/api/game.schema";
import { makeRewards } from "@/test/game-fixtures";
import { formatGameDate } from "@/features/game/game-presentation";
import { archiveDate, archiveMeta } from "./archive-date";

const instant = "2026-12-14T00:30:00Z";
const reward = makeRewards()[1];
const custom = { mode: "custom", date: "2026-03-17" } as const;

describe("archive dates", () => {
  it("keeps the timestamp unless a calendar day or hiding is requested", () => {
    const { container } = render(
      <>
        {archiveDate(instant)}
        {archiveDate(instant, { mode: "actual" })}
        {archiveDate(instant, custom)}
        {archiveDate(instant, { mode: "hidden" })}
      </>,
    );
    const times = Array.from(container.querySelectorAll("time"));
    expect(times.map((time) => time.dateTime)).toEqual([
      instant,
      instant,
      "2026-03-17",
    ]);
    expect(times.map((time) => time.textContent)).toEqual([
      formatGameDate(instant),
      formatGameDate(instant),
      "2026年3月17日",
    ]);
    expect(archiveMeta("", instant, { mode: "hidden" })).toBeNull();
  });

  it("accepts valid leap days and rejects ambiguous dates on both feeds", () => {
    const valid = { ...custom, date: "2024-02-29" };
    for (const dateDisplay of [
      undefined,
      valid,
      { ...custom, date: "2026-02-29" },
      { ...custom, date: instant },
      { mode: "hidden", date: custom.date },
      { mode: "inherit" },
      null,
    ]) {
      const allowed = dateDisplay === undefined || dateDisplay === valid;
      expect(
        gameRewardSchema.safeParse({ ...reward, dateDisplay }).success,
      ).toBe(allowed);
      expect(
        mailboxArchiveSchema.safeParse({
          category: "session_clues",
          items: [
            {
              id: "a:c",
              assignmentId: "a",
              clueId: "c",
              sessionTitle: "旅程",
              title: "线索",
              unlockedAt: instant,
              dateDisplay,
            },
          ],
          nextCursor: null,
        }).success,
      ).toBe(allowed);
    }
  });
});
