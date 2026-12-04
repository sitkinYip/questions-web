import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { minigameEntryUrl } from "@/api/game.schema";
import type { GameApiError } from "@/api/game.client";
import type { GameAnswerResult } from "@/api/game.contracts";
import { StarRingEmblem } from "@/components/brand/StarRingEmblem";
import { AppDialog } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/Button";
import { overlayPriority } from "@/components/ui/overlay-context";
import { useOptionalTheme } from "@/components/ui/theme-context";
import { uiCopy } from "@/config/ui-copy";
import type { SafeArea } from "./protocol";
import { useMinigameBridge, type MinigameSession } from "./useMinigameBridge";

const copy = uiCopy.minigame;
const emptySafeArea = { top: 0, right: 0, bottom: 0, left: 0 };

type Props = {
  session: MinigameSession | null;
  muted: boolean;
  onClose: () => void;
  onSettled: (result: GameAnswerResult) => void;
  onRequestError: (error: GameApiError) => void;
};

export function MiniGameModal({
  session,
  muted,
  onClose,
  onSettled,
  onRequestError,
}: Props) {
  const [confirmSession, setConfirmSession] = useState<MinigameSession | null>(
    null,
  );
  const confirming = !!session && session === confirmSession;
  const exitRef = useRef<HTMLButtonElement>(null);
  const continueRef = useRef<HTMLButtonElement>(null);
  const valid =
    !!session && minigameEntryUrl.safeParse(session.config.entryUrl).success;
  function close() {
    setConfirmSession(null);
    onClose();
  }
  function requestExit() {
    if (session?.mode !== "play" || !valid) close();
    else if (confirming) {
      setConfirmSession(null);
      exitRef.current?.focus();
    } else setConfirmSession(session);
  }

  useLayoutEffect(() => {
    if (confirming) continueRef.current?.focus();
  }, [confirming]);

  return (
    <AppDialog
      overlayId="minigame"
      priority={overlayPriority.minigame}
      open={!!session}
      onOpenChange={requestExit}
      accessibleTitle={copy.label}
      closeOnOutside={false}
      overlayClassName="minigame-overlay"
      contentClassName="minigame-surface"
    >
      {session && (
        <>
          <Button ref={exitRef} className="minigame-exit" onClick={requestExit}>
            {copy.exit}
          </Button>
          {valid ? (
            <GameFrame
              session={session}
              muted={muted}
              onClose={close}
              onRequestExit={requestExit}
              onSettled={onSettled}
              onRequestError={onRequestError}
              confirming={confirming}
            />
          ) : (
            <p className="minigame-status" role="alert">
              {copy.unavailable}
            </p>
          )}
          {confirming && (
            <div className="minigame-confirm">
              <section aria-label={copy.confirmExit}>
                <h2>{copy.confirmExit}</h2>
                <p>{copy.exitDetail}</p>
                <div className="minigame-actions">
                  <Button
                    variant="primary"
                    ref={continueRef}
                    onClick={requestExit}
                  >
                    {copy.continue}
                  </Button>
                  <Button variant="danger" onClick={close}>
                    {copy.exit}
                  </Button>
                </div>
              </section>
            </div>
          )}
        </>
      )}
    </AppDialog>
  );
}

function GameFrame({
  session,
  muted,
  onClose,
  onRequestExit,
  onSettled,
  onRequestError,
  confirming,
}: Omit<Props, "session"> & {
  session: MinigameSession;
  confirming: boolean;
  onRequestExit: () => void;
}) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const safeAreaRef = useRef<HTMLDivElement>(null);
  const [safeArea, setSafeArea] = useState<SafeArea>(emptySafeArea);
  const [generation, setGeneration] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);
  const theme = useOptionalTheme()?.resolvedTheme ?? "dark";
  const context = useMemo(
    () => ({ theme, muted, reducedMotion, safeArea }),
    [theme, muted, reducedMotion, safeArea],
  );
  const { status, reload } = useMinigameBridge({
    frameRef,
    session,
    context,
    generation,
    onClose,
    onRequestExit,
    onSettled,
    onRequestError,
  });

  useLayoutEffect(() => {
    function measure() {
      if (!safeAreaRef.current) return;
      const style = window.getComputedStyle(safeAreaRef.current);
      const next = {
        top: Number.parseFloat(style.paddingTop) || 0,
        right: Number.parseFloat(style.paddingRight) || 0,
        bottom: Number.parseFloat(style.paddingBottom) || 0,
        left: Number.parseFloat(style.paddingLeft) || 0,
      };
      setSafeArea((value) =>
        value.top === next.top &&
        value.right === next.right &&
        value.bottom === next.bottom &&
        value.left === next.left
          ? value
          : next,
      );
    }
    const motion =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : undefined;
    const updateMotion = () => setReducedMotion(motion?.matches ?? false);
    measure();
    updateMotion();
    motion?.addEventListener("change", updateMotion);
    window.addEventListener("resize", measure);
    return () => {
      motion?.removeEventListener("change", updateMotion);
      window.removeEventListener("resize", measure);
    };
  }, []);

  return (
    <div className="minigame-stage" inert={confirming || undefined}>
      <div
        ref={safeAreaRef}
        className="minigame-safe-area"
        aria-hidden="true"
      />
      {status !== "failed" && (
        <iframe
          key={generation}
          ref={frameRef}
          src={session.config.entryUrl}
          title={copy.label}
          sandbox="allow-scripts allow-same-origin allow-pointer-lock"
          referrerPolicy="strict-origin-when-cross-origin"
          allow="fullscreen"
          inert={status !== "ready" || undefined}
        />
      )}
      {status === "loading" && (
        <div className="minigame-status" role="status">
          <StarRingEmblem className="minigame-ring" />
          {copy.loading}
        </div>
      )}
      {status === "failed" && (
        <div className="minigame-status">
          <p role="alert">{copy.loadFailed}</p>
          <div className="minigame-actions">
            <Button
              variant="primary"
              onClick={() => {
                reload();
                setGeneration((value) => value + 1);
              }}
            >
              {copy.retryLoad}
            </Button>
            <Button onClick={onClose}>{copy.exit}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
