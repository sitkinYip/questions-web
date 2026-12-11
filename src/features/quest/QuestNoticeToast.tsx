import { useEffect, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { WarningCircleIcon } from "@phosphor-icons/react";
import { uiCopy } from "@/config/ui-copy";

export interface QuestNotice {
  message: string;
  durationMs: number;
  sequence: number;
}

export function QuestNoticeToast({
  notice,
  onDismiss,
}: {
  notice: QuestNotice | null;
  onDismiss: (notice: QuestNotice) => void;
}) {
  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(
      () => onDismiss(notice),
      notice.durationMs,
    );
    return () => window.clearTimeout(timeout);
  }, [notice, onDismiss]);

  return createPortal(
    <div className="quest-notice-viewport">
      <div
        className="quest-notice"
        data-tone="danger"
        role="status"
        aria-live="assertive"
        aria-atomic="true"
      >
        {notice && (
          <div
            key={notice.sequence}
            className="quest-notice__capsule"
            style={
              {
                "--quest-notice-duration": `${notice.durationMs}ms`,
              } as CSSProperties
            }
          >
            <span className="quest-notice__emblem" aria-hidden="true">
              <WarningCircleIcon size={15} weight="fill" />
            </span>
            <span className="sr-only">{uiCopy.answerFeedback.danger} </span>
            <span className="quest-notice__message">{notice.message}</span>
            <span className="quest-notice__lifeline" aria-hidden="true" />
            <button
              type="button"
              className="quest-notice__dismiss"
              aria-label={uiCopy.questNoticeToast.dismiss}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => onDismiss(notice)}
            />
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
