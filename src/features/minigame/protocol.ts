import {
  isJsapiMethod,
  isPlainObject,
  type JsapiManifest,
  type JsapiRequestPayload,
  type JsapiResponse,
} from "./jsapi/types";

export const MINIGAME_PROTOCOL_VERSION = 1;
export const BOOT_MESSAGE_TYPE = "starward:boot";
export const CONNECT_MESSAGE_TYPE = "starward:connect";
// 跨源页面内按下 Escape 时，游戏可用标准 game:event 请求宿主确认。
export const EXIT_REQUEST_EVENT = "exit_requested";

export type MinigameMode = "play" | "replay";
export type SafeArea = Record<"top" | "right" | "bottom" | "left", number>;
export type HostState = {
  wrongCount: number;
  cooldownUntil: string | null;
  locked: boolean;
  serverTime: string;
};
export type HostContext = {
  protocolVersion: typeof MINIGAME_PROTOCOL_VERSION;
  sessionId: string;
  mode: MinigameMode;
  theme: "light" | "dark";
  muted: boolean;
  reducedMotion: boolean;
  safeArea: SafeArea;
  config: Record<string, unknown>;
  rules: {
    hasPenalty: boolean;
    judgeMode: "result" | "score" | "answer";
    minScore?: number;
  };
  state: HostState;
  jsapi?: JsapiManifest;
};
export type ContextUpdate = Pick<
  HostContext,
  "theme" | "muted" | "reducedMotion" | "safeArea"
>;
export type SubmitPayload = {
  outcome: "passed" | "failed";
  score?: number;
  answer?: string;
  summary?: string;
  durationMs?: number;
  stats?: Record<string, string | number>;
};
export type SubmitAck = HostState & {
  result: "correct" | "incorrect" | "already_completed" | "rejected";
  reason?: string;
  hostWillClose: boolean;
};
export type HostMessage =
  | { type: "host:init"; payload: HostContext }
  | { type: "host:contextUpdate"; payload: ContextUpdate }
  | { type: "host:stateUpdate"; payload: HostState }
  | JsapiResponse
  | {
      type: "host:response";
      requestId: string;
      ok: true;
      data: SubmitAck;
    }
  | {
      type: "host:response";
      requestId: string;
      ok: false;
      error: { code: string; message: string };
    };
export type GameMessage =
  | {
      type: "game:ready";
      payload: {
        capabilities: {
          inGameCooldown: boolean;
          inGameRetry: boolean;
          customExit: boolean;
        };
      };
    }
  | { type: "game:submit"; requestId: string; payload: SubmitPayload }
  | { type: "game:jsapi"; requestId: string; payload: JsapiRequestPayload }
  | {
      type: "game:exit";
      payload: {
        reason?: "user_cancel" | "completed" | "error";
        message?: string;
      };
    }
  | {
      type: "game:event";
      payload: { name: string; payload?: Record<string, unknown> };
    };

const isString = (value: unknown): value is string => typeof value === "string";
const isIdentifier = (value: unknown): value is string =>
  isString(value) && value.trim().length > 0;
const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
const optional = (value: unknown, guard: (value: unknown) => boolean) =>
  value === undefined || guard(value);

export function parseBootMessage(raw: unknown) {
  return isPlainObject(raw) &&
    raw.type === BOOT_MESSAGE_TYPE &&
    raw.protocolVersion === MINIGAME_PROTOCOL_VERSION
    ? { type: BOOT_MESSAGE_TYPE, protocolVersion: MINIGAME_PROTOCOL_VERSION }
    : null;
}

function isSubmitPayload(
  value: Record<string, unknown>,
): value is SubmitPayload {
  return (
    (value.outcome === "passed" || value.outcome === "failed") &&
    optional(value.score, isNumber) &&
    optional(value.answer, isString) &&
    optional(value.summary, isString) &&
    optional(
      value.durationMs,
      (duration) => isNumber(duration) && duration >= 0,
    ) &&
    optional(
      value.stats,
      (stats) =>
        isPlainObject(stats) &&
        Object.values(stats).every((item) => isNumber(item) || isString(item)),
    )
  );
}

export function parseGameMessage(raw: unknown): GameMessage | null {
  if (!isPlainObject(raw) || !isPlainObject(raw.payload)) return null;
  const { payload, requestId } = raw;
  switch (raw.type) {
    case "game:ready": {
      const { capabilities } = payload;
      if (!isPlainObject(capabilities)) return null;
      const { inGameCooldown, inGameRetry, customExit = false } = capabilities;
      return typeof inGameCooldown === "boolean" &&
        typeof inGameRetry === "boolean" &&
        typeof customExit === "boolean"
        ? {
            type: raw.type,
            payload: {
              capabilities: { inGameCooldown, inGameRetry, customExit },
            },
          }
        : null;
    }
    case "game:submit":
      return isIdentifier(requestId) && isSubmitPayload(payload)
        ? { type: raw.type, requestId, payload }
        : null;
    case "game:jsapi": {
      const { method, params } = payload;
      return isIdentifier(requestId) &&
        requestId.length <= 100 &&
        isJsapiMethod(method) &&
        (params === undefined || isPlainObject(params))
        ? { type: raw.type, requestId, payload: { method, params } }
        : null;
    }
    case "game:exit": {
      const { reason, message } = payload;
      return (reason === undefined ||
        reason === "user_cancel" ||
        reason === "completed" ||
        reason === "error") &&
        (message === undefined || isString(message))
        ? { type: raw.type, payload: { reason, message } }
        : null;
    }
    case "game:event":
      return isIdentifier(payload.name) &&
        (payload.payload === undefined || isPlainObject(payload.payload))
        ? {
            type: raw.type,
            payload: { name: payload.name, payload: payload.payload },
          }
        : null;
    default:
      return null;
  }
}

function isTimestamp(value: unknown): value is string {
  if (
    !isString(value) ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(
      value,
    ) ||
    !Number.isFinite(Date.parse(value))
  )
    return false;
  const day = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  return (
    Number.isFinite(day.getTime()) &&
    day.toISOString().slice(0, 10) === value.slice(0, 10)
  );
}

export function computeServerTimeOffsetMs(
  serverTime: string,
  now = Date.now(),
) {
  return isTimestamp(serverTime) && Number.isFinite(now)
    ? Date.parse(serverTime) - now
    : 0;
}

export function computeRemainingCooldownMs(
  cooldownUntil: string | null,
  offset = 0,
  now = Date.now(),
) {
  return isTimestamp(cooldownUntil) &&
    Number.isFinite(offset) &&
    Number.isFinite(now)
    ? Math.max(0, Date.parse(cooldownUntil) - now - offset)
    : 0;
}

const entryPath =
  /^\/minigames\/[a-z0-9][a-z0-9-]{1,47}\/[a-f0-9]{10}\/index\.html$/;

export function isAllowedMinigameUrl(
  value: string,
  playerOrigin: string,
  configuredOrigins = "",
) {
  try {
    const url = new URL(value);
    if (
      url.origin === playerOrigin ||
      (url.protocol !== "https:" && url.protocol !== "http:")
    )
      return false;
    if (value !== url.origin + url.pathname || !entryPath.test(url.pathname))
      return false;
    return (
      url.origin === "https://games.sitkin.top" ||
      configuredOrigins
        .split(",")
        .some((origin) => origin.trim() === url.origin)
    );
  } catch {
    return false;
  }
}
