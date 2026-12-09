import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { authState, gameApi } from "@/api/game.client";
import type { GameHomeLetter, HomeLetterAckResult } from "@/api/game.contracts";
import { classifySafeUrl } from "@/domain/content/parser";
import { createRequestId } from "@/shared/request-id";
import { HomeLetterModal } from "./HomeLetterModal";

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
  const [exiting, setExiting] = useState<{
    letter: GameHomeLetter;
    to?: string;
  } | null>(null);

  // 保留本次首批信件的顺序和总数，回执后的轮询也不会改变排队序号。
  if (enabled && !queue.length && letters?.length) {
    const unique = new Map(letters.map((letter) => [letter.id, letter]));
    setQueue([...unique.values()].slice(0, 3));
  }
  if (!enabled) {
    if (exiting) setExiting(null);
    return null;
  }

  const letter = exiting?.letter ?? queue[completed];
  if (!letter) return null;

  const complete = (action: HomeLetterAckResult["lastAction"]) => {
    if (
      exiting ||
      handled.current.has(letter.id) ||
      authState.get()?.playerId !== playerId
    )
      return;
    handled.current.add(letter.id);
    const destination =
      action === "cta" ? classifySafeUrl(letter.actionUrl) : null;

    setExiting({
      letter,
      to: destination?.target === "internal" ? destination.href : undefined,
    });
    setCompleted(completed + 1);
    // 传输层重试沿用本次请求标识，离场和跳转无需等待回执。
    void gameApi
      .ackHomeLetter(letter.id, { action, requestId: createRequestId() })
      .catch(() => {});
    if (destination?.target === "external") {
      window.open(destination.href, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <HomeLetterModal
      key={letter.id}
      letter={letter}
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
