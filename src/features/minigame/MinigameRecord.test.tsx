import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import type { GameMinigameSubmissionMeta } from "@/api/game.contracts";
import { uiCopy } from "@/config/ui-copy";
import type { Quest, QuestAttempt } from "@/domain/quest/types";
import { makeMinigameConfig } from "@/test/game-fixtures";
import { MinigameRecord } from "./MinigameRecord";

const copy = uiCopy.minigame;
const quest: Quest = {
  id: "minigame",
  step: 1,
  revision: "1",
  kind: "minigame",
  minigame: makeMinigameConfig(),
  prompt: "",
  content: [],
  clues: [],
  acceptedAnswers: [],
  options: [],
  penaltyDurationsMs: [],
  autoNext: false,
  isFinal: false,
};
const attempt: QuestAttempt = {
  questId: quest.id,
  status: "completed",
  input: "",
  wrongCount: 0,
  penaltyEndsAt: null,
  completedAt: 1,
};
const meta: GameMinigameSubmissionMeta = {
  outcome: "passed",
  summary: "全 5 关 · 15 星",
  score: 500,
  durationMs: 42_300,
  stats: { starsCollected: 15 },
};

afterEach(cleanup);

function renderRecord(lastSubmissionMeta: GameMinigameSubmissionMeta | null) {
  return render(
    <MinigameRecord
      activeQuest={quest}
      activeAttempt={{ ...attempt, lastSubmissionMeta }}
    />,
  );
}

it("展示通关徽章、成就标题和完整战绩，隐藏内部统计", () => {
  const { container } = renderRecord(meta);

  expect(screen.getByText(copy.completed)).toBeVisible();
  expect(screen.getByRole("heading", { name: meta.summary })).toBeVisible();
  expect(screen.getByText(copy.scoreLabel)).toBeVisible();
  expect(screen.getByText(copy.durationLabel)).toBeVisible();
  const [score, duration] = screen.getAllByRole("definition");
  expect(score).toHaveTextContent(/^500 分$/);
  expect(duration).toHaveTextContent(/^42\.3 秒$/);
  expect(container).not.toHaveTextContent("starsCollected");
});

it("仅有摘要和得分时只渲染一个指标", () => {
  renderRecord({
    ...meta,
    summary: copy.previewPassed,
    score: 100,
    durationMs: null,
  });

  expect(screen.getByText(copy.completed)).toBeVisible();
  expect(
    screen.getByRole("heading", { name: copy.previewPassed }),
  ).toBeVisible();
  expect(screen.getByText(copy.scoreLabel)).toBeVisible();
  expect(screen.getByRole("definition")).toHaveTextContent(/^100 分$/);
  expect(screen.queryByText(copy.durationLabel)).toBeNull();
});

it("无战绩数据时提升通关标题并省略指标区", () => {
  const { container } = renderRecord(null);

  expect(screen.getByRole("heading", { name: copy.completed })).toBeVisible();
  expect(screen.getAllByText(copy.completed)).toHaveLength(1);
  expect(container.querySelector("dl")).toBeNull();
});

it("保留仅有的零秒用时并将空白摘要视为空", () => {
  renderRecord({ ...meta, summary: "  ", score: null, durationMs: 0 });

  expect(screen.getByRole("heading", { name: copy.completed })).toBeVisible();
  expect(screen.getByText(copy.durationLabel)).toBeVisible();
  expect(screen.getByRole("definition")).toHaveTextContent(/^0 秒$/);
  expect(screen.queryByText(copy.scoreLabel)).toBeNull();
});

it("小游戏不可用时通过状态提示说明原因", () => {
  render(
    <MinigameRecord
      activeQuest={{ ...quest, minigame: null }}
      activeAttempt={{ ...attempt, status: "unanswered" }}
    />,
  );

  expect(screen.getByRole("status")).toHaveTextContent(copy.unavailable);
  expect(screen.queryByText(copy.completed)).toBeNull();
});

it("星穹轨道、勋章及图标均为隐藏的视觉装饰", () => {
  const { container } = renderRecord(meta);

  expect(container.querySelector(".minigame-record__medal")).toHaveAttribute(
    "aria-hidden",
    "true",
  );
  expect(container.querySelector(".minigame-record__sky")).toHaveAttribute(
    "aria-hidden",
    "true",
  );
  const vectors = container.querySelectorAll("svg");
  expect(vectors.length).toBeGreaterThan(2);
  vectors.forEach((vector) =>
    expect(vector).toHaveAttribute("aria-hidden", "true"),
  );
  expect(screen.queryByRole("img")).toBeNull();
});
