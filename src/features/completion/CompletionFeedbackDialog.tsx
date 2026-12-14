import { useId } from "react";
import { useExitSnapshot } from "@/shared/motion/useExitSnapshot";
import { uiCopy } from "@/config/ui-copy";
import { AppDialog } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/Button";
import { RitualParticles } from "@/components/effects/RitualParticles";
import { CelebrationBurst } from "@/components/effects/CelebrationBurst";
import {
  CelebrationCoreArc,
  CelebrationOrbits,
} from "@/components/effects/CelebrationOrbits";
import { overlayPriority } from "@/components/ui/overlay-context";

interface CompletionFeedbackDialogProps {
  variant: "final" | "multi" | null;
  completedCount: number;
  onContinue: () => void;
}

const STAR_PATH =
  "M 140 80 C 145 121 159 135 200 140 C 159 145 145 159 140 200 C 135 159 121 145 80 140 C 121 135 135 121 140 80 Z";

function CompletionStage({
  isFinal,
  count,
}: {
  isFinal: boolean;
  count: number;
}) {
  const goldCore = useId();
  return (
    <div className="celebration-stage completion-stage" aria-hidden="true">
      <CelebrationBurst
        gold={isFinal}
        sparks={isFinal ? "final" : undefined}
        fineRays={isFinal}
      />
      <svg className="celebration-svg" viewBox="0 0 280 280" fill="none">
        {isFinal && (
          <defs>
            <radialGradient id={goldCore} r="68%">
              <stop
                offset="18%"
                stopColor="var(--color-celebration-gold-core)"
              />
              <stop offset="100%" stopColor="var(--color-reward)" />
            </radialGradient>
          </defs>
        )}
        <CelebrationOrbits
          gold={isFinal}
          radius={isFinal ? 117 : 106}
          innerRadius={isFinal ? 87 : undefined}
        />
        <g
          className={`celebration-tilt completion-stage__ring${isFinal ? " celebration-gold" : ""}`}
        >
          <ellipse cx="140" cy="140" rx="132" ry="40" />
        </g>
        <g className="celebration-tilt completion-stage__ring completion-stage__ring--ice">
          <ellipse cx="140" cy="140" rx="107" ry="31" />
        </g>
        {isFinal && (
          <g className="celebration-float completion-stage__crest">
            <g className="completion-stage__secondary">
              <path d={STAR_PATH} />
            </g>
            <path
              d={STAR_PATH}
              className="completion-stage__star"
              fill={`url(#${goldCore})`}
            />
          </g>
        )}
      </svg>
      {isFinal ? (
        <div className="celebration-float completion-stage__flare">
          <i />
          <i />
        </div>
      ) : (
        <div className="celebration-core celebration-float completion-count">
          <CelebrationCoreArc />
          <span className="tabular-nums">{count}</span>
        </div>
      )}
      <RitualParticles gold={isFinal} />
    </div>
  );
}

export function CompletionFeedbackDialog({
  variant: requestedValue,
  completedCount,
  onContinue,
}: CompletionFeedbackDialogProps) {
  const snapshot = useExitSnapshot(requestedValue);
  const variant = snapshot.value;
  if (!variant) return null;
  const isFinal = variant === "final";
  const copy = uiCopy.completionFeedbackDialog;
  const title = isFinal ? copy.finalTitle : copy.combinedTitle;
  const description = isFinal
    ? copy.finalDescription
    : copy.combinedDescription(completedCount);
  return (
    <AppDialog
      overlayId="quest-completion"
      priority={overlayPriority.completion}
      open={snapshot.open}
      onExitComplete={snapshot.release}
      onOpenChange={() => undefined}
      accessibleTitle={title}
      accessibleDescription={description}
      overlayClassName={`celebration-backdrop completion-backdrop ${isFinal ? "is-final" : "is-multi"}`}
      contentClassName="celebration-dialog completion-dialog"
      closeOnEscape={false}
      closeOnOutside={false}
    >
      <CompletionStage key={variant} isFinal={isFinal} count={completedCount} />
      <div className="celebration-message">
        <div className="celebration-copy">
          <h2 className="celebration-title">{title}</h2>
          <p className="celebration-description">{description}</p>
        </div>
        <Button
          variant="primary"
          className="celebration-action"
          onClick={onContinue}
          data-modal-initial-focus
        >
          {isFinal ? copy.revealFinal : copy.viewCombined}
        </Button>
      </div>
    </AppDialog>
  );
}
