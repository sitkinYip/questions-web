import { useId } from "react";
import { uiCopy } from "@/config/ui-copy";
import type { LetterCoverMeta } from "@/domain/letter/types";

export function CeladonSeal({
  title,
  seal,
}: {
  title?: string;
  seal?: string;
}) {
  const [initial] =
    seal?.trim() || title?.trim() || uiCopy.letterExperience.sealFallback;
  return (
    <span className="letter-celadon-seal" aria-hidden="true">
      {initial}
    </span>
  );
}

export function CeladonLandscape() {
  const mist = useId();
  return (
    <svg viewBox="0 0 162 196" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={mist} x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity="0.26" />
          <stop
            offset="1"
            stopColor="var(--letter-canvas)"
            stopOpacity="0.04"
          />
        </linearGradient>
      </defs>
      <circle
        cx="118"
        cy="46"
        r="15"
        fill="var(--letter-paper-surface)"
        opacity="0.72"
      />
      <g fill={`url(#${mist})`}>
        <path d="M0 124 Q42 96 86 112 T162 102 V196 H0 Z" opacity="0.5" />
        <path d="M0 148 Q56 124 106 142 T162 132 V196 H0 Z" />
      </g>
      <path d="M22 26 V92" stroke="currentColor" opacity="0.22" />
    </svg>
  );
}

export function NocturneMoon({ framed = false }: { framed?: boolean }) {
  return (
    <svg
      className="letter-nocturne-moon"
      viewBox={framed ? "0 0 120 150" : "33 33 70 70"}
      width={framed ? 112 : 26}
      height={framed ? 140 : 26}
      fill="currentColor"
      aria-hidden="true"
    >
      {framed && (
        <>
          <circle
            cx="60"
            cy="68"
            r="36"
            fill="none"
            stroke="currentColor"
            opacity="0.22"
          />
          <path d="M60 112 V132" stroke="currentColor" opacity="0.34" />
          <circle cx="60" cy="136" r="2" opacity="0.72" />
        </>
      )}
      <path
        d="M68 46 A22 22 0 1 0 68 90"
        fill="none"
        stroke="var(--letter-accent-strong)"
        strokeWidth={framed ? 1.25 : 2.75}
        strokeLinecap="round"
      />
      <path d="M77 50 L79 55 84 57 79 59 77 64 75 59 70 57 75 55 Z" />
    </svg>
  );
}

export function PostageLighthouse() {
  return (
    <svg viewBox="0 0 52 64" fill="currentColor" aria-hidden="true">
      <circle
        cx="36"
        cy="18"
        r="6"
        fill="var(--letter-paper-surface)"
        opacity="0.82"
      />
      <path d="M18 46 L21 26 H25 L28 46 Z" opacity="0.72" />
      <path
        d="M20 23 H26 V26.5 H20 Z"
        fill="var(--letter-accent-strong)"
        opacity="0.78"
      />
      <path d="M0 47 Q13 43 26 47 T52 46 V64 H0 Z" opacity="0.22" />
      <path d="M0 53 Q14 49 28 53 T52 52 V64 H0 Z" opacity="0.34" />
    </svg>
  );
}

export function LetterPostmark({ coverMeta }: { coverMeta?: LetterCoverMeta }) {
  const copy = uiCopy.letterExperience.postmark;
  const top = coverMeta?.seal || copy.station;
  const center = coverMeta?.stampCenter || copy.brand;
  const bottom = coverMeta?.stampBottom || copy.imprint;
  return (
    <svg
      className="letter-postmark-seal"
      viewBox="0 0 80 80"
      aria-hidden="true"
    >
      <g fill="none" stroke="currentColor">
        <circle cx="40" cy="40" r="34" strokeWidth="1.3" />
        <circle cx="40" cy="40" r="26" strokeDasharray="2.5 2" />
        <path d="M15 34 H65 M15 46 H65" />
      </g>
      <g fill="currentColor" textAnchor="middle" letterSpacing="1">
        <text
          x="40"
          y="30"
          fontSize="8.5"
          letterSpacing="1.5"
          textLength={top.length > 3 ? 28 : undefined}
          lengthAdjust="spacingAndGlyphs"
        >
          {top}
        </text>
        <text
          x="40"
          y="43"
          fontSize="7.5"
          fontFamily="ui-monospace, monospace"
          textLength={center.length > 5 ? 44 : undefined}
          lengthAdjust="spacingAndGlyphs"
        >
          {center}
        </text>
        <text
          x="40"
          y="56"
          fontSize="8"
          letterSpacing="1.2"
          textLength={bottom.length > 3 ? 30 : undefined}
          lengthAdjust="spacingAndGlyphs"
        >
          {bottom}
        </text>
      </g>
    </svg>
  );
}
