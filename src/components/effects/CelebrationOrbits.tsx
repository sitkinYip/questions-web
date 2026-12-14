import { useId } from "react";

export function CelebrationOrbits({
  gold,
  radius,
  innerRadius,
}: {
  gold: boolean;
  radius: number;
  innerRadius?: number;
}) {
  return (
    <>
      <circle
        className={`celebration-track${gold ? " celebration-gold" : ""}`}
        cx="140"
        cy="140"
        r={radius}
      />
      <g className={`celebration-orbit${gold ? " celebration-gold" : ""}`}>
        <OrbitTrail center={140} radius={radius} angle={62} />
        <circle
          className="celebration-orbit__node"
          cx="140"
          cy={140 - radius}
          r="3.7"
        />
        <circle
          className="celebration-orbit__node celebration-orbit__node--opposite"
          cx="140"
          cy={140 + radius}
          r="2.2"
        />
      </g>
      {innerRadius && (
        <g className="celebration-orbit celebration-orbit--inner">
          <circle
            className="celebration-track"
            cx="140"
            cy="140"
            r={innerRadius}
            strokeDasharray="4 9"
          />
          <circle
            className="celebration-orbit__node"
            cx={140 + innerRadius}
            cy="140"
            r="2.5"
          />
          <circle
            className="celebration-orbit__node celebration-gold"
            cx={140 - innerRadius}
            cy="140"
            r="2"
          />
        </g>
      )}
    </>
  );
}

export function CelebrationCoreArc({ gold = false }: { gold?: boolean }) {
  return (
    <svg
      className={`celebration-core-arc${gold ? " celebration-gold" : ""}`}
      viewBox="0 0 100 100"
      fill="none"
    >
      <circle className="celebration-track" cx="50" cy="50" r="46" />
      <OrbitTrail center={50} radius={46} angle={76} />
      <circle className="celebration-orbit__node" cx="50" cy="4" r="2.2" />
    </svg>
  );
}

function OrbitTrail({
  center,
  radius,
  angle,
}: {
  center: number;
  radius: number;
  angle: number;
}) {
  const gradient = useId();
  const arc = {
    cx: center,
    cy: center,
    r: radius,
    pathLength: 360,
    strokeDasharray: `${angle} ${360 - angle}`,
    transform: `rotate(${-90 - angle} ${center} ${center})`,
  };
  return (
    <>
      <defs>
        <linearGradient id={gradient} x1="100%" y1="50%" x2="62%" y2="98%">
          <stop
            offset="0%"
            stopColor="var(--celebration-stage-ink)"
            stopOpacity="0.12"
          />
          <stop offset="100%" stopColor="var(--celebration-stage-ink)" />
        </linearGradient>
      </defs>
      <circle
        className="celebration-orbit__trail"
        stroke={`url(#${gradient})`}
        {...arc}
      />
      <circle
        className="celebration-orbit__arc"
        stroke={`url(#${gradient})`}
        {...arc}
      />
    </>
  );
}
