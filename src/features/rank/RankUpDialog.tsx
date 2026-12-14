import { useId, type CSSProperties } from "react";
import { SparkleIcon } from "@phosphor-icons/react";
import { useExitSnapshot } from "@/shared/motion/useExitSnapshot";
import { uiCopy } from "@/config/ui-copy";
import { AppDialog } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/Button";
import { overlayPriority } from "@/components/ui/overlay-context";
import { CelebrationBurst } from "@/components/effects/CelebrationBurst";
import {
  CelebrationCoreArc,
  CelebrationOrbits,
} from "@/components/effects/CelebrationOrbits";
import { RitualParticles } from "@/components/effects/RitualParticles";
import type { QuestRank } from "@/domain/quest/types";

interface RankUpDialogProps {
  rank: QuestRank | null;
  onClose: () => void;
}

function RankCrestStage({ code }: { code: string }) {
  const uid = useId();
  const starIce = `${uid}-star-ice`;
  const starGold = `${uid}-star-gold`;
  const ringIce = `${uid}-ring-ice`;
  const ringGold = `${uid}-ring-gold`;

  return (
    <div className="celebration-stage rank-up-emblem" aria-hidden="true">
      <CelebrationBurst gold sparks="rank" />
      <div className="rank-up-orbit">
        <svg
          className="celebration-svg rank-up-svg"
          viewBox="0 0 280 280"
          fill="none"
        >
          <defs>
            <radialGradient id={starIce} r="57%">
              <stop offset="0%" stopColor="var(--color-star-core)" />
              <stop offset="54%" stopColor="var(--color-star-mid)" />
              <stop offset="100%" stopColor="var(--color-star-edge)" />
            </radialGradient>
            <linearGradient id={starGold} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop
                offset="0%"
                stopColor="var(--color-celebration-gold-core)"
                stopOpacity=".55"
              />
              <stop offset="65%" stopColor="var(--color-reward)" />
            </linearGradient>
            <linearGradient id={ringIce}>
              <stop
                offset="0%"
                stopColor="var(--color-accent)"
                stopOpacity=".26"
              />
              <stop
                offset="44%"
                stopColor="var(--color-accent-strong)"
                stopOpacity=".86"
              />
              <stop
                offset="100%"
                stopColor="var(--color-accent)"
                stopOpacity=".36"
              />
            </linearGradient>
            <linearGradient id={ringGold}>
              <stop
                offset="0%"
                stopColor="var(--color-reward)"
                stopOpacity=".24"
              />
              <stop
                offset="55%"
                stopColor="var(--color-reward)"
                stopOpacity=".89"
              />
              <stop
                offset="100%"
                stopColor="var(--color-reward)"
                stopOpacity=".34"
              />
            </linearGradient>
          </defs>

          <CelebrationOrbits gold radius={107} innerRadius={82} />

          {/* 后弧与前弧使用同一倾角和相位，星冕穿过两条交错轨道。 */}
          <g className="celebration-tilt rank-up-svg__tilt">
            <path
              d="M 27 140 A 113 29 0 0 1 253 140"
              stroke={`url(#${ringIce})`}
              strokeWidth="3.6"
              opacity=".62"
            />
          </g>
          <g className="celebration-tilt rank-up-svg__tilt rank-up-svg__tilt--gold">
            <path
              d="M 35 140 A 105 25 0 0 1 245 140"
              stroke={`url(#${ringGold})`}
              strokeWidth="3.2"
              opacity=".62"
            />
          </g>

          <g className="rank-up-svg__crest">
            <path
              d="M 140 55 Q 146 130 225 140 Q 146 150 140 225 Q 134 150 55 140 Q 134 130 140 55 Z"
              fill={`url(#${starGold})`}
              transform="rotate(45 140 140)"
              opacity=".88"
            />
            <path
              d="M 140 38 Q 148 124 232 140 Q 148 156 140 242 Q 132 156 48 140 Q 132 124 140 38 Z"
              fill={`url(#${starIce})`}
            />
          </g>

          <g className="celebration-tilt rank-up-svg__tilt">
            <path
              d="M 253 140 A 113 29 0 0 1 27 140"
              stroke={`url(#${ringIce})`}
              strokeWidth="5.6"
            />
          </g>
          <g className="celebration-tilt rank-up-svg__tilt rank-up-svg__tilt--gold">
            <path
              d="M 245 140 A 105 25 0 0 1 35 140"
              stroke={`url(#${ringGold})`}
              strokeWidth="4.4"
            />
          </g>
        </svg>

        <div className="celebration-core rank-up-core">
          <CelebrationCoreArc gold />
          <span
            className="rank-up-core__value tabular-nums"
            style={{ "--rank-code-length": code.length } as CSSProperties}
          >
            <small>Lv.</small>
            <strong>{code}</strong>
          </span>
        </div>
      </div>
      <RitualParticles gold />
    </div>
  );
}

export function RankUpDialog({
  rank: requestedValue,
  onClose,
}: RankUpDialogProps) {
  const snapshot = useExitSnapshot(requestedValue);
  const rank = snapshot.value;
  if (!rank) return null;
  const description = `Lv.${rank.code} · ${uiCopy.rankUpDialog.description}`;

  return (
    <AppDialog
      overlayId="rank-up"
      priority={overlayPriority.rank}
      open={snapshot.open}
      onExitComplete={snapshot.release}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      accessibleTitle={rank.name}
      accessibleDescription={description}
      overlayClassName="celebration-backdrop rank-up-backdrop"
      contentClassName="celebration-dialog rank-up-dialog"
      closeOnOutside={false}
    >
      <RankCrestStage code={rank.code} />
      <div className="celebration-message">
        <div className="celebration-copy rank-up-copy">
          <p className="rank-up-badge">
            <SparkleIcon size={14} weight="fill" aria-hidden="true" />
            <span>{uiCopy.rankUpDialog.title}</span>
          </p>
          <h2 className="celebration-title">{rank.name}</h2>
          <p className="celebration-description rank-up-description tabular-nums">
            {description}
          </p>
        </div>
        <Button
          variant="primary"
          className="celebration-action rank-up-action"
          onClick={onClose}
          data-modal-initial-focus
        >
          {uiCopy.rankUpDialog.continueAdventure}
        </Button>
      </div>
    </AppDialog>
  );
}
