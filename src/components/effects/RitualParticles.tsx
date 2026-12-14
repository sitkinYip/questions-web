import type { CSSProperties } from "react";

export function RitualParticles({ gold = false }: { gold?: boolean }) {
  return (
    <div className="celebration-dust" aria-hidden="true">
      {Array.from({ length: 14 }, (_, index) => (
        <i
          key={index}
          className={gold && index % 2 === 0 ? "celebration-gold" : undefined}
          style={
            {
              left: `${30 + ((index * 17) % 44)}%`,
              top: `${34 + ((index * 13) % 38)}%`,
              "--dust-size": `${2 + (index % 3) * 0.65}px`,
              "--dust-x": `${((index * 31) % 95) - 47}px`,
              "--dust-y": `${((index * 43) % 89) - 44}px`,
              "--dust-delay": `${index * -370}ms`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
