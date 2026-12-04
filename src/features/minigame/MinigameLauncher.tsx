import {
  ArrowRightIcon,
  CheckCircleIcon,
  GameControllerIcon,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/Button";
import { uiCopy } from "@/config/ui-copy";
import type { QuestCardProps } from "@/features/quest/quest-card.types";

const copy = uiCopy.minigame;

export function MinigameLauncher({
  activeQuest,
  activeAttempt,
  availability,
  isPermanentlyLocked,
  isTemporarilyLocked,
  now,
  minigameLaunching,
  onLaunchMinigame,
  canMoveNext,
  moveTo,
  nextIndex,
}: QuestCardProps) {
  const config = activeQuest.minigame;
  const disabled =
    availability.status !== "available" ||
    isPermanentlyLocked ||
    isTemporarilyLocked ||
    !config;
  const meta = activeAttempt.lastSubmissionMeta;
  if (activeAttempt.status === "completed") {
    return (
      <div className="minigame-dock">
        <div className="minigame-record">
          <strong>
            <CheckCircleIcon aria-hidden="true" />
            {copy.completed}
            {meta?.summary ? ` · ${meta.summary}` : ""}
          </strong>
          {(meta?.score != null || meta?.durationMs != null) && (
            <span>
              {[
                meta.score != null ? copy.score(meta.score) : null,
                meta.durationMs != null
                  ? copy.duration(
                      (meta.durationMs / 1000).toLocaleString("zh-CN", {
                        maximumFractionDigits: 1,
                      }),
                    )
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          )}
        </div>
        {(config?.allowReplay || canMoveNext) && (
          <div className="minigame-dock__actions">
            {config?.allowReplay && (
              <Button
                size="small"
                disabled={disabled}
                onClick={(event) => {
                  event.currentTarget.focus();
                  onLaunchMinigame?.("replay");
                }}
              >
                {copy.replay}
              </Button>
            )}
            {canMoveNext && (
              <Button
                variant="primary"
                size="small"
                onClick={() => moveTo(nextIndex)}
              >
                {uiCopy.questAnswerForm.next}
                <ArrowRightIcon size={16} aria-hidden="true" />
              </Button>
            )}
          </div>
        )}
      </div>
    );
  }
  const seconds = Math.max(
    0,
    Math.ceil(((activeAttempt.penaltyEndsAt ?? now) - now) / 1000),
  );
  return (
    <div className="minigame-dock">
      <Button
        variant="primary"
        disabled={disabled}
        aria-busy={minigameLaunching || undefined}
        aria-disabled={minigameLaunching || undefined}
        onClick={(event) => {
          if (minigameLaunching) return;
          event.currentTarget.focus();
          onLaunchMinigame?.("play");
        }}
      >
        <GameControllerIcon size={20} aria-hidden="true" />
        {minigameLaunching
          ? copy.starting
          : isTemporarilyLocked
            ? copy.cooldown(seconds)
            : config?.actionLabel || copy.startChallenge}
      </Button>
      {!config && <span>{copy.unavailable}</span>}
    </div>
  );
}
