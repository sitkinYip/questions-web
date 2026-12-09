import type { ReactNode } from "react";
import { matchPath, useLocation } from "react-router-dom";
import { gameNavigation } from "@/features/game/game-navigation";
import {
  GameHomeFeedContext,
  useGameHomePolling,
  useLegacyGameHomePolling,
} from "@/features/game/game-queries";
import { useGame } from "@/features/game/useGame";
import { HomeLetterFlow } from "@/features/home-letter/HomeLetterFlow";

export function GameHomeFeed({ children }: { children: ReactNode }) {
  const { player } = useGame();
  const { pathname } = useLocation();
  const inMainShell = gameNavigation.some(({ to }) => matchPath(to, pathname));
  const home = useGameHomePolling(player.id, inMainShell);
  const aggregate = home !== null;
  useLegacyGameHomePolling(player.id, inMainShell && !aggregate);
  const feed = inMainShell ? (aggregate ? "aggregate" : "legacy") : null;

  return (
    <GameHomeFeedContext.Provider value={feed}>
      {children}
      <HomeLetterFlow
        key={player.id}
        playerId={player.id}
        enabled={pathname === "/" && !player.mustChangePassword}
        letters={home?.homeLetters?.items}
      />
    </GameHomeFeedContext.Provider>
  );
}
