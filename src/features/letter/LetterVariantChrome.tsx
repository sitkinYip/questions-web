import { useId } from "react";
import { uiCopy } from "@/config/ui-copy";
import type { Letter, LetterVariant } from "@/domain/letter/types";
import { CeladonSeal, LetterPostmark, NocturneMoon } from "./LetterLiteraryArt";

const starPath =
  "M 140 50 Q 145 128 202 140 Q 145 152 140 230 Q 135 152 78 140 Q 135 128 140 50 Z";

export function LetterStar({ className }: { className: string }) {
  return (
    <svg
      className={className}
      viewBox="60 44 160 192"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d={starPath} />
    </svg>
  );
}

export function LetterOrbitSeal({ celestial }: { celestial: boolean }) {
  const starGradient = useId();
  return (
    <svg
      className="letter-orbit-seal"
      viewBox="0 0 280 280"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={starGradient} x2="35%" y2="100%">
          <stop stopColor="var(--letter-title-ink)" />
          <stop offset="48%" stopColor="var(--letter-accent-strong)" />
          <stop offset="100%" stopColor="var(--letter-accent)" />
        </linearGradient>
      </defs>
      {celestial && (
        <g stroke="currentColor">
          <circle cx="140" cy="140" r="111" strokeWidth="2.3" />
          <circle
            cx="140"
            cy="140"
            r="95"
            fill="var(--letter-canvas)"
            fillOpacity="0.76"
            strokeOpacity="0.56"
            strokeWidth="2"
          />
        </g>
      )}
      <path
        d="M 36 140 A 104 30 0 0 1 244 140"
        transform="rotate(-14 140 140)"
        stroke="currentColor"
        strokeWidth="3"
        strokeOpacity="0.45"
      />
      <path
        d={starPath}
        fill={`url(#${starGradient})`}
        transform={celestial ? "translate(35 35) scale(.75)" : undefined}
      />
      <path
        d="M 244 140 A 104 30 0 0 1 36 140"
        transform="rotate(-14 140 140)"
        stroke="currentColor"
        strokeWidth="3"
        strokeOpacity="0.8"
      />
      {celestial && (
        <g fill="currentColor">
          <circle cx="140" cy="29" r="3.4" />
          <circle cx="251" cy="140" r="3.4" />
          <circle cx="140" cy="251" r="3.4" />
          <circle cx="29" cy="140" r="3.4" />
          <circle cx="140" cy="140" r="5" fill="var(--letter-title-ink)" />
        </g>
      )}
    </svg>
  );
}

export function LetterStarChart() {
  return (
    <svg
      className="letter-star-chart"
      viewBox="0 0 360 300"
      fill="none"
      stroke="currentColor"
      aria-hidden="true"
    >
      <circle cx="180" cy="150" r="143" />
      <circle cx="180" cy="150" r="112" strokeDasharray="2 6" />
      <path d="M 37 150 H 323 M 180 7 V 293" opacity="0.65" />
      <ellipse
        cx="180"
        cy="150"
        rx="174"
        ry="49"
        transform="rotate(-17 180 150)"
      />
    </svg>
  );
}

export function LetterCornerMarks() {
  return (
    <span className="letter-corner-marks" aria-hidden="true">
      <span />
      <span />
      <span />
      <span />
    </span>
  );
}

export function LetterPaperDecoration({ variant }: { variant: LetterVariant }) {
  const frame = <div className="letter-paper-frame" aria-hidden="true" />;
  switch (variant) {
    case "celadon":
    case "postmark":
      return <div className="letter-paper-art" aria-hidden="true" />;
    case "aurora":
      return (
        <div className="letter-paper-art" aria-hidden="true">
          {frame}
        </div>
      );
    case "editorial":
      return (
        <div className="letter-paper-art" aria-hidden="true">
          <span className="letter-paper-margin" />
        </div>
      );
    case "celestial":
      return (
        <div className="letter-paper-art" aria-hidden="true">
          <LetterStarChart />
          {frame}
          <LetterCornerMarks />
        </div>
      );
    default:
      return frame;
  }
}

function LetterHeaderMark({ letter }: { letter: Letter }) {
  switch (letter.variant) {
    case "celadon":
      return (
        <span className="letter-celadon-rule" aria-hidden="true">
          <CeladonSeal title={letter.title} seal={letter.coverMeta?.seal} />
        </span>
      );
    case "nocturne":
      return <NocturneMoon />;
    case "postmark":
      return <LetterPostmark coverMeta={letter.coverMeta} />;
    case "editorial":
      return <span className="letter-editorial-rule" aria-hidden="true" />;
    default:
      return <LetterStar className="letter-header-star" />;
  }
}

export function LetterPaperHeader({ letter }: { letter: Letter }) {
  const { variant, title, description } = letter;
  const copy = uiCopy.letterExperience;
  if (!copy.variants[variant]) {
    return (
      <header>
        <p className="eyebrow">{copy.label(variant)}</p>
        {title && <h1>{title}</h1>}
        {description && <p>{description}</p>}
      </header>
    );
  }

  return (
    <header className="letter-variant-header">
      <LetterHeaderMark letter={letter} />
      <h1>{title || copy.untitled}</h1>
      {description && (
        <span className="letter-header-description">{description}</span>
      )}
      {(variant === "celestial" || variant === "nocturne") && (
        <span className="letter-celestial-divider" aria-hidden="true">
          <span />
        </span>
      )}
    </header>
  );
}

export function LetterVoiceStatus({ label }: { label?: string }) {
  return (
    <div className="letter-voice-status" role="status">
      {label && (
        <span>
          <svg
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M 2 6.5 V 9.5 M 6 3 V 13 M 10 5 V 11 M 14 6.5 V 9.5" />
          </svg>
          {label}
        </span>
      )}
    </div>
  );
}
