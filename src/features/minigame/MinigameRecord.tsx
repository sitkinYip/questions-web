import { useId } from "react";
import { CheckCircleIcon, TimerIcon, TrophyIcon } from "@phosphor-icons/react";
import { uiCopy } from "@/config/ui-copy";
import type { QuestCardProps } from "@/features/quest/quest-card.types";

const copy = uiCopy.minigame;

function MinigameMedal() {
  const id = useId();
  const core = `${id}-core`;
  const gold = `${id}-gold`;

  return (
    <div className="minigame-record__medal" aria-hidden="true">
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <defs>
          <radialGradient id={core} cx="44%" cy="37%">
            <stop stopColor="var(--color-minigame-medal-core)" />
            <stop offset="100%" stopColor="var(--color-minigame-medal-edge)" />
          </radialGradient>
          <linearGradient id={gold} x2="35%" y2="100%">
            <stop stopColor="var(--color-celebration-gold-core)" />
            <stop offset="58%" stopColor="var(--color-reward)" />
            <stop offset="100%" stopColor="var(--color-reward)" />
          </linearGradient>
        </defs>
        <circle cx="24" cy="24" r="19" fill={`url(#${core})`} />
        <circle
          cx="24"
          cy="24"
          r="21"
          fill="none"
          stroke="var(--color-reward-border)"
          strokeWidth="0.65"
        />
        <g transform="rotate(-16 24 24)" fill="none">
          <ellipse
            cx="24"
            cy="24"
            rx="22.5"
            ry="7.5"
            stroke="var(--glow-accent-soft)"
            strokeWidth="2.5"
          />
          <ellipse
            cx="24"
            cy="24"
            rx="22.5"
            ry="7.5"
            stroke="var(--color-accent)"
            strokeWidth="0.75"
            opacity="0.72"
          />
        </g>
        <path
          d="M24 8c1.6 9.5 3.8 12.2 11 15.5-7.2 2.7-9.4 6.1-11 15.5-1.6-9.4-3.8-12.8-11-15.5C20.2 20.2 22.4 17.5 24 8Z"
          fill={`url(#${gold})`}
          stroke="var(--color-celebration-gold-core)"
          strokeWidth="0.5"
        />
        <path
          d="M2.5 27C10 31 33 25 44 18"
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth="0.65"
          opacity="0.68"
        />
      </svg>
      <div className="minigame-record__orbit">
        <svg viewBox="0 0 48 48" aria-hidden="true">
          <path
            d="M7 11a21.4 21.4 0 0 1 28-5"
            fill="none"
            stroke="var(--color-reward)"
            strokeWidth="1.15"
            strokeLinecap="round"
          />
          <circle cx="35" cy="6" r="3.1" fill="var(--color-reward-glow)" />
          <circle
            cx="35"
            cy="6"
            r="1.45"
            fill="var(--color-celebration-gold-core)"
          />
        </svg>
      </div>
      <svg
        className="minigame-record__seal"
        viewBox="0 0 48 48"
        aria-hidden="true"
      >
        <circle
          cx="38"
          cy="37.5"
          r="6.6"
          fill="var(--color-minigame-seal)"
          stroke="var(--color-success)"
          strokeWidth="0.85"
        />
        <path
          d="m35 37.6 2 2 3.9-4.3"
          fill="none"
          stroke="var(--color-minigame-status-text)"
          strokeWidth="1.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

const sky = (
  <svg className="minigame-record__sky" viewBox="0 0 182 82" aria-hidden="true">
    <g transform="rotate(-16 110 36)" fill="none" stroke="currentColor">
      <ellipse cx="110" cy="36" rx="68" ry="22" strokeWidth="0.65" />
      <path
        d="M30 34C33 14 67 5 110 5s77 9 80 29"
        strokeWidth="0.7"
        strokeDasharray="2 4"
      />
    </g>
    <path
      d="M139 12q.8 4.2 5 5-4.2.8-5 5-.8-4.2-5-5 4.2-.8 5-5ZM65 36q.5 2.8 3.5 3.5-3 .7-3.5 3.5-.5-2.8-3.5-3.5 3-.7 3.5-3.5ZM167 49q.6 3.4 4 4-3.4.6-4 4-.6-3.4-4-4 3.4-.6 4-4Z"
      fill="currentColor"
    />
  </svg>
);

export function MinigameRecord({
  activeQuest,
  activeAttempt,
}: Pick<QuestCardProps, "activeQuest" | "activeAttempt">) {
  const { score, durationMs, summary } = activeAttempt.lastSubmissionMeta ?? {};
  const title = summary?.trim();

  return (
    <>
      {activeAttempt.status === "completed" && (
        <div className="minigame-record">
          {sky}
          <div className="minigame-record__header">
            <MinigameMedal />
            <div className="minigame-record__heading">
              {title ? (
                <span className="minigame-record__status">
                  <CheckCircleIcon size={13} weight="fill" aria-hidden="true" />
                  {copy.completed}
                </span>
              ) : null}
              <h2 className="minigame-record__title">
                {title || copy.completed}
              </h2>
            </div>
          </div>
          {score != null || durationMs != null ? (
            <dl className="minigame-record__metrics">
              {score != null ? (
                <div className="minigame-record__metric minigame-record__metric--score">
                  <TrophyIcon size={18} weight="duotone" aria-hidden="true" />
                  <dt>{copy.scoreLabel}</dt>
                  <dd>
                    {score} <span>{copy.scoreUnit}</span>
                  </dd>
                </div>
              ) : null}
              {durationMs != null ? (
                <div className="minigame-record__metric minigame-record__metric--duration">
                  <TimerIcon size={18} weight="duotone" aria-hidden="true" />
                  <dt>{copy.durationLabel}</dt>
                  <dd>
                    {(durationMs / 1000).toLocaleString("zh-CN", {
                      maximumFractionDigits: 1,
                    })}{" "}
                    <span>{copy.durationUnit}</span>
                  </dd>
                </div>
              ) : null}
            </dl>
          ) : null}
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
