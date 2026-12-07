import { ArrowRightIcon, GameControllerIcon } from "@phosphor-icons/react";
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
  dockClassName,
}: QuestCardProps & {
  dockClassName: "quest-input-dock" | "quest-inline-dock";
}) {
  const config = activeQuest.minigame;
  const completed = activeAttempt.status === "completed";
  if (completed && !config?.allowReplay && !canMoveNext) return null;

  const disabled =
    availability.status !== "available" ||
    isPermanentlyLocked ||
    isTemporarilyLocked ||
    !config;
  const seconds = Math.max(
    0,
    Math.ceil(((activeAttempt.penaltyEndsAt ?? now) - now) / 1000),
  );
  return (
    <div className={dockClassName}>
      <div className="minigame-dock">
        {completed ? (
          <>
            {config?.allowReplay && (
              <Button
                className="minigame-replay-btn"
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
                className="answer-next-btn"
                onClick={() => moveTo(nextIndex)}
              >
                {uiCopy.questAnswerForm.next}
                <ArrowRightIcon size={16} weight="bold" aria-hidden="true" />
              </Button>
            )}
          </>
        ) : (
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
        )}
      </div>
    </div>
  );
}
