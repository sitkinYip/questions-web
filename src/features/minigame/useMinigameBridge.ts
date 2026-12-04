import {
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { gameApi, GameApiError, isRetryableGameError } from "@/api/game.client";
import type {
  GameAnswerResult,
  GameLevel,
  GameMinigameConfig,
  GameMinigameSubmitInput,
} from "@/api/game.contracts";
import { uiCopy } from "@/config/ui-copy";
import { createRequestId } from "@/shared/request-id";
import {
  computeRemainingCooldownMs,
  computeServerTimeOffsetMs,
  CONNECT_MESSAGE_TYPE,
  EXIT_REQUEST_EVENT,
  MINIGAME_PROTOCOL_VERSION,
  parseBootMessage,
  parseGameMessage,
  type ContextUpdate,
  type HostMessage,
  type HostState,
} from "./protocol";

export function minigameHostState(
  level: GameLevel,
  serverTime: string,
): HostState {
  const cooldown = Date.parse(level.cooldownUntil);
  return {
    wrongCount: level.wrongCount,
    locked: level.locked,
    cooldownUntil: Number.isFinite(cooldown)
      ? new Date(cooldown).toISOString()
      : null,
    serverTime,
  };
}

export type MinigameSession = {
  assignmentId: string;
  levelId: string;
  config: GameMinigameConfig;
  state: HostState;
  hasPenalty: boolean;
  timeOffset: number;
} & (
  | { mode: "play"; attemptToken: string }
  | { mode: "replay"; attemptToken: null }
);

type Response = Extract<HostMessage, { type: "host:response" }>;

export function useMinigameBridge({
  frameRef,
  session,
  context,
  generation,
  onClose,
  onRequestExit,
  onSettled,
  onRequestError,
}: {
  frameRef: RefObject<HTMLIFrameElement | null>;
  session: MinigameSession;
  context: ContextUpdate;
  generation: number;
  onClose: () => void;
  onRequestExit: () => void;
  onSettled: (result: GameAnswerResult) => void;
  onRequestError: (error: GameApiError) => void;
}) {
  const [status, setStatus] = useState<"loading" | "ready" | "failed">(
    "loading",
  );
  const portRef = useRef<MessagePort | null>(null);
  const token = useRef(session.attemptToken);
  const round = useRef<{ key: string; input: GameMinigameSubmitInput } | null>(
    null,
  );
  const snapshot = useRef({ state: session.state, offset: session.timeOffset });
  const getContext = useEffectEvent(() => context);
  const close = useEffectEvent(onClose);
  const requestExit = useEffectEvent(onRequestExit);
  const settle = useEffectEvent(onSettled);
  const requestError = useEffectEvent(onRequestError);

  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const gameOrigin = new URL(session.config.entryUrl).origin;
    const sessionId = createRequestId();
    const controller = new AbortController();
    const candidates = new Map<"load" | "boot", MessagePort>();
    let loaded = false;
    let failed = false;
    let pending = false;
    let closing = false;
    let inGameCooldown = false;
    let latestResponse: Response | undefined;
    let cooldownTimer: number | undefined;
    let closeTimer: number | undefined;

    function send(message: HostMessage) {
      portRef.current?.postMessage(message);
    }

    function currentState(): HostState {
      const { state, offset } = snapshot.current;
      const now = Date.now();
      return {
        ...state,
        cooldownUntil:
          computeRemainingCooldownMs(state.cooldownUntil, offset, now) > 0
            ? state.cooldownUntil
            : null,
        serverTime: new Date(now + offset).toISOString(),
      };
    }

    function scheduleCooldown() {
      window.clearTimeout(cooldownTimer);
      const { state, offset } = snapshot.current;
      const remaining = computeRemainingCooldownMs(state.cooldownUntil, offset);
      if (!state.cooldownUntil) return;
      if (remaining > 0) {
        cooldownTimer = window.setTimeout(
          scheduleCooldown,
          Math.min(remaining, 2_147_483_647),
        );
      } else {
        const updated = currentState();
        snapshot.current = { state: updated, offset };
        send({ type: "host:stateUpdate", payload: updated });
      }
    }

    function closeSoon(result?: GameAnswerResult) {
      closing = true;
      closeTimer = window.setTimeout(() => {
        close();
        if (result) settle(result);
      }, 120);
    }

    async function submit(
      message: Extract<
        ReturnType<typeof parseGameMessage>,
        { type: "game:submit" }
      >,
    ) {
      const { requestId, payload } = message;
      function reply(
        data: Omit<Extract<Response, { ok: true }>["data"], keyof HostState>,
      ) {
        latestResponse = {
          type: "host:response",
          requestId,
          ok: true,
          data: { ...currentState(), ...data },
        };
        send(latestResponse);
      }
      function reject(code: string, message: string) {
        send({
          type: "host:response",
          requestId,
          ok: false,
          error: { code, message },
        });
      }

      if (latestResponse?.requestId === requestId && latestResponse.ok) {
        send({
          ...latestResponse,
          data: { ...latestResponse.data, ...currentState() },
        });
        return;
      }
      if (closing) return;
      if (session.mode === "replay") {
        const hostWillClose = payload.outcome === "passed";
        reply({ result: "already_completed", hostWillClose });
        if (hostWillClose) closeSoon();
        return;
      }
      const { locked, cooldownUntil } = currentState();
      if (locked || cooldownUntil) {
        reply({
          result: "rejected",
          reason: locked ? "LOCKED" : "COOLING_DOWN",
          hostWillClose: false,
        });
        return;
      }
      if (!token.current || pending) {
        reject(
          pending ? "SUBMIT_PENDING" : "ATTEMPT_UNAVAILABLE",
          pending
            ? uiCopy.minigame.submitting
            : uiCopy.minigame.attemptUnavailable,
        );
        return;
      }

      const { outcome, score, answer, summary, durationMs, stats } = payload;
      const submission = (round.current ??= {
        key: createRequestId(),
        input: {
          outcome,
          score,
          answer,
          summary,
          durationMs,
          stats,
          attemptToken: token.current,
        },
      });
      pending = true;
      try {
        const result = await gameApi.submitAnswer(
          session.assignmentId,
          session.levelId,
          undefined,
          submission.key,
          submission.input,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        round.current = null;
        token.current = result.nextAttemptToken ?? null;
        const level = result.assignment.levels.find(
          ({ id }) => id === session.levelId,
        );
        const serverTime = result.assignment.serverTime;
        if (level)
          snapshot.current = {
            state: minigameHostState(level, serverTime),
            offset: computeServerTimeOffsetMs(serverTime),
          };
        const state = currentState();
        const hostWillClose =
          result.result !== "incorrect" ||
          state.locked ||
          (!!state.cooldownUntil && !inGameCooldown) ||
          !token.current;
        reply({
          result: result.result,
          reason: result.rejectedReason,
          hostWillClose,
        });
        if (result.result !== "incorrect") closeSoon(result);
        else {
          settle(result);
          if (hostWillClose) closeSoon();
          else {
            send({ type: "host:stateUpdate", payload: state });
            scheduleCooldown();
          }
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof GameApiError) {
          reject(error.code, error.message);
          if (!isRetryableGameError(error)) {
            round.current = null;
            requestError(error);
          }
        } else reject("REQUEST_FAILED", uiCopy.gameClient.requestFailed);
      } finally {
        pending = false;
      }
    }

    function releasePorts() {
      portRef.current?.close();
      portRef.current = null;
      for (const port of candidates.values()) port.close();
      candidates.clear();
    }

    function fail() {
      failed = true;
      controller.abort();
      releasePorts();
      setStatus("failed");
    }

    function connect(trigger: "load" | "boot") {
      if (
        failed ||
        portRef.current ||
        candidates.has(trigger) ||
        !frame?.contentWindow ||
        typeof MessageChannel !== "function"
      )
        return;
      const { port1, port2 } = new MessageChannel();
      candidates.set(trigger, port1);
      port1.onmessage = (event: MessageEvent<unknown>) => {
        if (
          failed ||
          controller.signal.aborted ||
          (portRef.current && portRef.current !== port1)
        )
          return;
        const message = parseGameMessage(event.data);
        if (!message) return;
        if (!portRef.current) {
          portRef.current = port1;
          for (const candidate of candidates.values())
            if (candidate !== port1) candidate.close();
          candidates.clear();
          window.clearTimeout(handshakeTimer);
          setStatus("ready");
          send({ type: "host:contextUpdate", payload: getContext() });
          scheduleCooldown();
        }
        if (message.type === "game:ready")
          inGameCooldown = message.payload.capabilities.inGameCooldown;
        if (message.type === "game:submit") void submit(message);
        if (message.type === "game:exit" && !closing) close();
        if (
          message.type === "game:event" &&
          message.payload.name === EXIT_REQUEST_EVENT &&
          !closing
        )
          requestExit();
      };
      port1.start();
      frame.contentWindow.postMessage(
        {
          type: CONNECT_MESSAGE_TYPE,
          protocolVersion: MINIGAME_PROTOCOL_VERSION,
          sessionId,
        },
        gameOrigin,
        [port2],
      );
      port1.postMessage({
        type: "host:init",
        payload: {
          ...getContext(),
          protocolVersion: MINIGAME_PROTOCOL_VERSION,
          sessionId,
          mode: session.mode,
          config: session.config.gameConfig,
          rules: {
            hasPenalty: session.hasPenalty,
            judgeMode: session.config.judgeMode,
            minScore: session.config.minScore ?? undefined,
          },
          state: currentState(),
        },
      } satisfies HostMessage);
    }

    function onLoad() {
      // 首次 load 可能晚于 boot。后续导航须重新载入可信入口。
      if (loaded) {
        if (!closing) fail();
        return;
      }
      loaded = true;
      connect("load");
    }

    function onBoot(event: MessageEvent<unknown>) {
      if (
        event.origin === gameOrigin &&
        event.source === frame?.contentWindow &&
        parseBootMessage(event.data)
      )
        connect("boot");
    }

    const handshakeTimer = window.setTimeout(fail, 12_000);
    frame.addEventListener("load", onLoad);
    window.addEventListener("message", onBoot);
    return () => {
      controller.abort();
      releasePorts();
      frame.removeEventListener("load", onLoad);
      window.removeEventListener("message", onBoot);
      window.clearTimeout(handshakeTimer);
      window.clearTimeout(cooldownTimer);
      window.clearTimeout(closeTimer);
    };
  }, [frameRef, generation, session]);

  useLayoutEffect(() => {
    portRef.current?.postMessage({
      type: "host:contextUpdate",
      payload: context,
    } satisfies HostMessage);
  }, [context]);

  return { status, reload: () => setStatus("loading") };
}
