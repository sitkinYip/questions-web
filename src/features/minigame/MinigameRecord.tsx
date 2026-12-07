import { CheckCircleIcon } from "@phosphor-icons/react";
import { uiCopy } from "@/config/ui-copy";
import type { QuestCardProps } from "@/features/quest/quest-card.types";

const copy = uiCopy.minigame;

export function MinigameRecord({
  activeQuest,
  activeAttempt,
}: Pick<QuestCardProps, "activeQuest" | "activeAttempt">) {
  const meta = activeAttempt.lastSubmissionMeta;
  const stats = [
    meta?.score != null ? copy.score(meta.score) : null,
    meta?.durationMs != null
      ? copy.duration(
          (meta.durationMs / 1000).toLocaleString("zh-CN", {
            maximumFractionDigits: 1,
          }),
        )
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      {activeAttempt.status === "completed" && (
        <div className="minigame-record">
          <strong>
            <CheckCircleIcon aria-hidden="true" />
            {copy.completed}
            {meta?.summary ? ` · ${meta.summary}` : ""}
          </strong>
          {stats && <span>{stats}</span>}
        </div>
      )}
      {!activeQuest.minigame && (
        <p className="minigame-unavailable" role="status">
          {copy.unavailable}
        </p>
      )}
    </>
  );
}
