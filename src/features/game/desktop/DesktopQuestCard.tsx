import { useState } from "react";
import { LightbulbFilamentIcon } from "@phosphor-icons/react";
import { uiCopy } from "@/config/ui-copy";
import { Sheet } from "@/components/ui/Sheet";
import { overlayPriority } from "@/components/ui/overlay-context";
import { RichContent } from "@/features/content/RichContent";
import { QuestContent } from "@/features/media/QuestContent";
import { QuestAnswerForm } from "@/features/quest/QuestAnswerForm";
import {
  QuestCardChrome,
  QuestPenaltyNotice,
} from "@/features/quest/QuestPenaltyNotice";
import {
  AnswerFeedback,
  QuestAvailabilityNotice,
} from "@/features/quest/AnswerFeedback";
import { MinigameLauncher } from "@/features/minigame/MinigameLauncher";
import { MinigameRecord } from "@/features/minigame/MinigameRecord";
import type { QuestCardProps } from "@/features/quest/quest-card.types";

/** 桌面端题目阅读卡 + 卡片下方独立输入栏，与预览结构保持一致。 */
export function DesktopQuestCard(props: QuestCardProps) {
  const {
    activeQuest,
    activeAttempt,
    activeQuestionNumber,
    questCardRef,
    availability,
    feedback,
    feedbackTone,
    feedbackAutoDismiss,
    isPermanentlyLocked,
    isTemporarilyLocked,
    now,
    swipeHandlers,
  } = props;
  const [hintOpenForQuestId, setHintOpenForQuestId] = useState<string | null>(
    null,
  );
  const hints = activeQuest.content
    .map((item) => item.hint?.trim())
    .filter((hint): hint is string => Boolean(hint));
  const hasHints = hints.length > 0;
  const hintOpen = hasHints && hintOpenForQuestId === activeQuest.id;
  const lockState = isPermanentlyLocked
    ? "locked"
    : isTemporarilyLocked
      ? "cooldown"
      : undefined;

  return (
    <div className="desktop-question-column">
      <article
        ref={questCardRef}
        className="quest-card desktop-question"
        data-answer-state={activeAttempt.status}
        data-lock-state={lockState}
        tabIndex={-1}
        aria-label={uiCopy.desktopQuestCard.questionNumber(
          activeQuestionNumber,
        )}
        {...swipeHandlers}
      >
        <div
          className="desktop-question__reading"
          tabIndex={0}
          aria-label={uiCopy.desktopQuestCard.contentLabel}
        >
          <div className="quest-meta">
            <span className="quest-meta__num">
              {uiCopy.desktopQuestCard.questionNumber(activeQuestionNumber)}
            </span>
            {hasHints && (
              <button
                type="button"
                className="quest-clue-btn"
                aria-label={uiCopy.questContent.hint}
                aria-haspopup="dialog"
                aria-expanded={hintOpen}
                onClick={() => setHintOpenForQuestId(activeQuest.id)}
              >
                <LightbulbFilamentIcon
                  size={19}
                  weight={hintOpen ? "fill" : "regular"}
                  aria-hidden="true"
                />
              </button>
            )}
          </div>
          {lockState && (
            <QuestPenaltyNotice
              lockState={lockState}
              penaltyEndsAt={activeAttempt.penaltyEndsAt}
              now={now}
            />
          )}
          {activeQuest.title && <h1>{activeQuest.title}</h1>}
          <QuestContent
            items={activeQuest.content}
            fallback={activeQuest.prompt}
            hideHints
            onOpenImages={props.openImages}
            onOpenVideo={props.openVideo}
          />
          <QuestAvailabilityNotice availability={availability} />
          {feedback && (
            <AnswerFeedback
              key={feedback}
              message={feedback}
              tone={feedbackTone}
              autoDismiss={feedbackAutoDismiss}
            />
          )}
          {activeQuest.kind === "minigame" && (
            <MinigameRecord
              activeQuest={activeQuest}
              activeAttempt={activeAttempt}
            />
          )}
        </div>

        {hasHints && (
          <Sheet
            overlayId={`quest-hint-desktop-${activeQuest.id}`}
            priority={overlayPriority.content}
            open={hintOpen}
            onOpenChange={(nextOpen) =>
              setHintOpenForQuestId(nextOpen ? activeQuest.id : null)
            }
            title={uiCopy.questContent.hint}
            side="right"
            density="compact"
            className="quest-hint-sheet"
          >
            <div className="quest-hint-sheet__list">
              {hints.map((hint, index) => (
                <div className="quest-hint-sheet__item" key={index}>
                  <RichContent source={hint} />
                </div>
              ))}
            </div>
          </Sheet>
        )}

        <QuestCardChrome lockState={lockState} />
      </article>

      {activeQuest.kind === "minigame" ? (
        <MinigameLauncher {...props} dockClassName="quest-inline-dock" />
      ) : (
        <div className="quest-inline-dock">
          <QuestAnswerForm {...props} />
        </div>
      )}
    </div>
  );
}
