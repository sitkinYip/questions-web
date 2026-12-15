import { useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { authState, gameApi } from "@/api/game.client";
import type { GameHomeLetter, HomeLetterAckResult } from "@/api/game.contracts";
import { useOverlayStatus } from "@/components/ui/overlay-context";
import { classifySafeUrl } from "@/domain/content/parser";
import { createRequestId } from "@/shared/request-id";
import { HomeLetterModal } from "./HomeLetterModal";
import { lottieSource, useLetterLottie } from "./useLetterLottie";

const silentWindowMs = 2500;

interface HomeLetterFlowProps {
  playerId: string;
  enabled: boolean;
  letters?: readonly GameHomeLetter[];
}

export function HomeLetterFlow({
  playerId,
  enabled,
  letters,
}: HomeLetterFlowProps) {
  const navigate = useNavigate();
  const handled = useRef(new Set<string>());
  const [queue, setQueue] = useState<GameHomeLetter[]>([]);
  const [completed, setCompleted] = useState(0);
  const [displayed, setDisplayed] = useState<GameHomeLetter>();
  const [exiting, setExiting] = useState<{
    letter: GameHomeLetter;
    to?: string;
  } | null>(null);

  // 保留本次首批信件的顺序和总数，回执后的轮询也不会改变排队序号。
  if (enabled && !queue.length && letters?.length) {
    const unique = new Map(letters.map((letter) => [letter.id, letter]));
    setQueue([...unique.values()].slice(0, 3));
  }
  if (!enabled && exiting) setExiting(null);

  const letter = enabled ? (exiting?.letter ?? queue[completed]) : undefined;
  if (displayed && displayed !== letter) setDisplayed(undefined);
  const { activeId } = useOverlayStatus();
  const blocked = activeId !== null && activeId !== "home-letter";
  // After opening, AppDialog owns suspension (including the letter's own media viewer).
  const candidate = blocked && displayed !== letter ? undefined : letter;
  const { player, cache, cancelLoading } = useLetterLottie(candidate);
  useLayoutEffect(() => {
    if (!candidate || candidate === displayed) return;
    const reveal = () => {
      if (authState.get()?.playerId === playerId) setDisplayed(candidate);
    };
    if (player.status !== "loading") {
      reveal();
      return;
    }
    const timer = window.setTimeout(reveal, silentWindowMs);
    return () => window.clearTimeout(timer);
  }, [candidate, displayed, player.status, playerId]);

  const next = queue.slice(completed + 1).find(lottieSource);
  useLayoutEffect(() => {
    if (!letter || (blocked && !displayed)) {
      cache.clear();
      return;
    }
    if (!displayed || exiting || !next) return;
    const src = lottieSource(next);
    if (!src || src === lottieSource(displayed)) return;
    if (blocked) {
      cache.cancel(src);
      return;
    }
    // The next turn adopts this exact request, even if it is still in flight.
    void cache
      .prepare(src, next.template === "immersive")
      .ready.catch(() => {});
  }, [cache, next, displayed, letter, blocked, exiting]);

  if (!letter || displayed !== letter) return null;

  const complete = (action: HomeLetterAckResult["lastAction"] | "skip") => {
    if (
      exiting ||
      handled.current.has(letter.id) ||
      authState.get()?.playerId !== playerId
    )
      return;
    handled.current.add(letter.id);
    if (player.status === "loading") cancelLoading();
    const destination =
      action === "cta" ? classifySafeUrl(letter.actionUrl) : null;

    setExiting({
      letter,
      to: destination?.target === "internal" ? destination.href : undefined,
    });
    setCompleted(completed + 1);
    // 传输层重试沿用本次请求标识，离场和跳转无需等待回执。
    if (action !== "skip") {
      void gameApi
        .ackHomeLetter(letter.id, { action, requestId: createRequestId() })
        .catch(() => {});
    }
    if (destination?.target === "external") {
      window.open(destination.href, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <HomeLetterModal
      key={letter.id}
      letter={letter}
      player={player}
      open={!exiting}
      position={exiting ? completed : completed + 1}
      total={queue.length}
      onAction={complete}
      onExitComplete={() => {
        setExiting(null);
        if (exiting?.to) void navigate(exiting.to);
      }}
    />
  );
}
