import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LockSimpleIcon, StarFourIcon, TimerIcon } from "@phosphor-icons/react";
import { uiCopy } from "@/config/ui-copy";
import { FeedbackEmblem } from "@/features/quest/AnswerFeedback";

type QuestLockState = "cooldown" | "locked";

function formatPenaltyRemaining(milliseconds: number): string {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

export function QuestPenaltyNotice({
  lockState,
  penaltyEndsAt,
  now,
}: {
  lockState: QuestLockState;
  penaltyEndsAt: number | null;
  now: number;
}) {
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const [scrolledPast, setScrolledPast] = useState(false);
  const locked = lockState === "locked";
  const Icon = locked ? LockSimpleIcon : TimerIcon;
  const message = locked
    ? uiCopy.questAnswerForm.locked
    : uiCopy.questAnswerForm.penaltyRemaining(
        formatPenaltyRemaining((penaltyEndsAt ?? now) - now),
      );

  useEffect(() => {
    const notice = noticeRef.current;
    if (!notice || typeof IntersectionObserver !== "function") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.rootBounds) return;
        // A notice still below the viewport does not need a duplicate.
        setScrolledPast(
          !entry.isIntersecting &&
            entry.boundingClientRect.bottom <= entry.rootBounds.top,
        );
      },
      { root: notice.closest(".desktop-question__reading") },
    );
    observer.observe(notice);
    return () => observer.disconnect();
  }, []);

  function returnToTop() {
    const notice = noticeRef.current;
    const card = notice?.closest<HTMLElement>(".quest-card");
    const reading = notice?.closest<HTMLElement>(".desktop-question__reading");
    const reducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const behavior = reducedMotion ? "auto" : "smooth";

    (reading ?? card)?.focus({ preventScroll: true });
    if (reading) reading.scrollTo({ top: 0, behavior });
    else card?.scrollIntoView({ behavior, block: "start" });
  }

  return (
    <>
      <p
        ref={noticeRef}
        className="penalty-state"
        data-tone={locked ? "danger" : "neutral"}
        role="timer"
      >
        <FeedbackEmblem>
          <Icon size={15} weight="bold" />
        </FeedbackEmblem>
        <span className="feedback__content">{message}</span>
      </p>
      {scrolledPast &&
        createPortal(
          <div className="quest-penalty-float">
            <button
              type="button"
              className="quest-penalty-float__capsule"
              data-lock-state={lockState}
              aria-label={uiCopy.questAnswerForm.returnToPenalty(message)}
              onClick={returnToTop}
            >
              <Icon size={15} weight="bold" aria-hidden="true" />
              <span>{message}</span>
            </button>
          </div>,
          document.body,
        )}
    </>
  );
}

export function QuestCardChrome({ lockState }: { lockState?: QuestLockState }) {
  const locked = lockState === "locked";
  return (
    <div className="quest-card-chrome" aria-hidden="true">
      <i />
      <i />
      <i>{locked && <StarFourIcon size={12} weight="fill" />}</i>
      <i>{locked && <StarFourIcon size={9} weight="fill" />}</i>
    </div>
  );
}
