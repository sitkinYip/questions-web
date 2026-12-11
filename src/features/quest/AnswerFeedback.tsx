import { uiCopy } from "@/config/ui-copy";
import type { QuestAvailability } from "@/domain/quest/types";
import { CheckIcon, InfoIcon, WarningCircleIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";

interface AnswerFeedbackProps {
  message: string;
  tone: "neutral" | "success" | "danger";
  autoDismiss?: boolean;
}

const feedbackLabels = {
  neutral: uiCopy.answerFeedback.neutral,
  success: uiCopy.answerFeedback.success,
  danger: uiCopy.answerFeedback.danger,
} as const;

export function AnswerFeedback({
  message,
  tone,
  autoDismiss = false,
}: AnswerFeedbackProps) {
  const icon =
    tone === "success" ? (
      <CheckIcon size={14} weight="bold" />
    ) : tone === "danger" ? (
      <WarningCircleIcon size={15} weight="fill" />
    ) : (
      <InfoIcon size={15} weight="bold" />
    );

  return (
    <div
      className="feedback"
      data-tone={tone}
      role="status"
      aria-live={tone === "danger" ? "assertive" : "polite"}
      aria-atomic="true"
    >
      <FeedbackEmblem>{icon}</FeedbackEmblem>
      <span className="sr-only">{feedbackLabels[tone]} </span>
      <span className="feedback__content">{message}</span>
      {autoDismiss && (
        <span className="feedback__lifeline" aria-hidden="true" />
      )}
    </div>
  );
}

export function FeedbackEmblem({ children }: { children: ReactNode }) {
  return (
    <span className="feedback__emblem" aria-hidden="true">
      {children}
    </span>
  );
}

export function QuestAvailabilityNotice({
  availability,
}: {
  availability: QuestAvailability;
}) {
  if (availability.status === "available") return null;
  const message =
    availability.status === "not-started"
      ? uiCopy.questCard.startsAt(
          new Date(availability.startsAt).toLocaleString(),
        )
      : uiCopy.questCard.endedAt(
          new Date(availability.endedAt).toLocaleString(),
        );
  return (
    <div className="availability-notice" role="status">
      <FeedbackEmblem>
        <InfoIcon size={15} weight="bold" />
      </FeedbackEmblem>
      <span className="feedback__content">{message}</span>
    </div>
  );
}
