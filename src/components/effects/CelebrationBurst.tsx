import type { CSSProperties } from "react";

const SPARKS = [
  [16, 31, 5],
  [87, 28, 6],
  [11, 57, 4],
  [92, 60, 5],
  [24, 80, 4],
  [77, 81, 5],
  [38, 14, 4],
  [64, 15, 5],
  [46, 87, 3.5],
  [95, 45, 3.5],
] as const;

export function CelebrationBurst({
  gold = false,
  sparks,
  fineRays = false,
}: {
  gold?: boolean;
  sparks?: "final" | "rank";
  fineRays?: boolean;
}) {
  const rayCount = gold ? 12 : 10;
  return (
    <>
      <span className="celebration-aura" />
      {gold && <span className="celebration-aura celebration-aura--gold" />}
      <span className="celebration-wave" />
      {gold && <span className="celebration-wave celebration-gold" />}
      {Array.from({ length: rayCount }, (_, index) => (
        <span
          key={index}
          className={`celebration-ray${gold && index % 2 === 0 ? " celebration-gold" : ""}`}
          style={
            { "--ray-angle": `${(360 / rayCount) * index}deg` } as CSSProperties
          }
        />
      ))}
      {fineRays &&
        Array.from({ length: 6 }, (_, index) => (
          <span
            key={index}
            className="celebration-ray celebration-ray--fine"
            style={
              {
                "--ray-angle": `${60 * index + 15}deg`,
                "--spark-delay": `${index * -270}ms`,
              } as CSSProperties
            }
          />
        ))}
      {sparks &&
        SPARKS.map(([x, y, size], index) => (
          <span
            key={x}
            className={`celebration-spark${sparks === "rank" ? " rank-up-spark" : ""}${index % 2 === 0 ? " celebration-gold" : ""}`}
            style={
              {
                "--spark-launch": `${90 + index * 14}ms`,
                "--spark-delay": `${index * -360}ms`,
              } as CSSProperties
            }
          >
            <i
              style={
                {
                  left: `${x}%`,
                  top: `${y}%`,
                  "--spark-size": `${size}px`,
                } as CSSProperties
              }
            />
          </span>
        ))}
    </>
  );
}
