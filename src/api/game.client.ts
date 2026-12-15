import { uiCopy } from "@/config/ui-copy";
import { withSilentRetry, isTransientStatus } from "@/api/retry";
import { z } from "zod";
import {
  legacyStorageKey,
  readStorageItem,
  removeStorageItem,
  writeStorageItem,
} from "@/infrastructure/storage/namespace";
import {
  gameAnswerSchema,
  gameAssignmentSchema,
  gameAssignmentSummarySchema,
  gameHomeSchema,
  gameMinigameStartSchema,
  gameNotificationSchema,
  gamePlayerSchema,
  gameReadAllSchema,
  gameRewardSchema,
  homeLetterAckResultSchema,
  mailboxArchiveSchema,
  sessionClueArchiveDetailSchema,
  listOf,
} from "@/api/game.schema";
import type {
  GameMinigameSubmitInput,
  GameNotificationReadAllInput,
  HomeLetterAckResult,
  MailboxArchiveCategory,
} from "@/api/game.contracts";

export const pocketBaseUrl = (
  import.meta.env.VITE_POCKETBASE_URL || "https://api.sitkin.top"
).replace(/\/$/, "");
const storageKey = "starward:v2:auth";
const authSchema = z.object({ token: z.string(), playerId: z.string() });
type Auth = z.infer<typeof authSchema>;
function loadAuth(): Auth | null {
  try {
    return authSchema.parse(
      JSON.parse(readStorageItem(localStorage, storageKey) || "null"),
    );
  } catch {
    return null;
  }
}
let auth: Auth | null = loadAuth();
const listeners = new Set<() => void>();
export const authState = {
  get: () => auth,
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  set(value: Auth | null) {
    auth = value;
    try {
      if (value)
        writeStorageItem(localStorage, storageKey, JSON.stringify(value));
      else removeStorageItem(localStorage, storageKey);
    } catch {
      if (!value) {
        try {
          // Shadow a legacy token if its removal was blocked during logout.
          localStorage.setItem(storageKey, "null");
        } catch {
          /* In-memory logout remains usable when persistence is unavailable. */
        }
      }
    }
    for (const listener of listeners) listener();
  },
};
window.addEventListener("storage", (event) => {
  if (
    event.key === storageKey ||
    event.key === legacyStorageKey(storageKey) ||
    event.key === null
  ) {
    auth = loadAuth();
    for (const listener of listeners) listener();
  }
});

export class GameApiError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status = 0) {
    super(message);
    this.code = code;
    this.status = status;
  }
}
interface GameRequestOptions<T> {
  headers?: Record<string, string>;
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
  schema?: z.ZodType<T>;
  publicPath?: boolean;
  token?: string;
  retry?: boolean;
  timeoutMs?: number;
}

export function isRetryableGameError(error: unknown) {
  return (
    error instanceof GameApiError &&
    (error.code === "NETWORK_ERROR" ||
      error.code === "TIMEOUT" ||
      isTransientStatus(error.status))
  );
}

export function isFatalGameError(error: unknown) {
  return (
    error instanceof GameApiError &&
    ([401, 403, 404, 410].includes(error.status) ||
      error.code === "SESSION_OFFLINE")
  );
}

export function gameRequest<T>(
  path: string,
  options: GameRequestOptions<T> = {},
): Promise<T> {
  const token = options.token ?? auth?.token;
  // Capture the payload and credentials once, including the command's requestId.
  const body =
    options.body instanceof FormData
      ? options.body
      : options.body
        ? JSON.stringify(options.body)
        : undefined;
  return withSilentRetry(
    () => {
      if (!options.token && token !== auth?.token)
        throw new GameApiError("CANCELLED", uiCopy.gameClient.accountChanged);
      return gameRequestAttempt(path, options, token, body);
    },
    {
      signal: options.signal,
      retries: options.retry === false ? 0 : 3,
      cancelled: () =>
        new GameApiError("CANCELLED", uiCopy.gameClient.cancelled),
      shouldRetry: isRetryableGameError,
    },
  );
}

async function gameRequestAttempt<T>(
  path: string,
  options: GameRequestOptions<T>,
  token: string | undefined,
  body: string | FormData | undefined,
): Promise<T> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (options.signal?.aborted) abort();
  else options.signal?.addEventListener("abort", abort, { once: true });
  const timeout = window.setTimeout(abort, options.timeoutMs ?? 15_000);
  try {
    const form = options.body instanceof FormData;
    const response = await fetch(
      `${pocketBaseUrl}${options.publicPath ? path : `/api/questions/v1${path}`}`,
      {
        method: options.method || "GET",
        headers: {
          Accept: "application/json",
          ...options.headers,
          ...(token ? { Authorization: token } : {}),
          ...(options.body && !form
            ? { "Content-Type": "application/json" }
            : {}),
        },
        body,
        signal: controller.signal,
      },
    );
    // Proxies can return HTML or an empty body even for valid HTTP errors.
    let data;
    try {
      data = await response.json();
    } catch (error) {
      if (controller.signal.aborted || error instanceof TypeError) throw error;
      if (response.ok)
        throw new GameApiError(
          "CONTRACT_ERROR",
          uiCopy.gameClient.incompatibleVersion,
        );
      data = {};
    }
    if (!response.ok) {
      if (
        response.status === 401 &&
        auth?.token === token &&
        !options.publicPath
      )
        authState.set(null);
      throw new GameApiError(
        data?.error?.code || "REQUEST_FAILED",
        data?.error?.message ||
          (response.status === 401
            ? uiCopy.gameClient.invalidCredentials
            : uiCopy.gameClient.requestFailed),
        response.status,
      );
    }
    if (!options.publicPath && !options.token && token !== auth?.token)
      throw new GameApiError("CANCELLED", uiCopy.gameClient.accountChanged);
    if (options.schema) {
      const parsed = options.schema.safeParse(data);
      if (!parsed.success)
        throw new GameApiError(
          "CONTRACT_ERROR",
          uiCopy.gameClient.incompatibleVersion,
        );
      return parsed.data;
    }
    return data as T;
  } catch (error) {
    if (error instanceof GameApiError) throw error;
    if (options.signal?.aborted)
      throw new GameApiError("CANCELLED", uiCopy.gameClient.cancelled);
    if (controller.signal.aborted)
      throw new GameApiError("TIMEOUT", uiCopy.gameClient.timeout);
    throw new GameApiError("NETWORK_ERROR", uiCopy.gameClient.connectionLost);
  } finally {
    window.clearTimeout(timeout);
    options.signal?.removeEventListener("abort", abort);
  }
}
function submitAnswer(
  id: string,
  sessionLevelId: string,
  answer: string | undefined,
  requestId: string,
  minigame?: GameMinigameSubmitInput,
  signal?: AbortSignal,
) {
  return gameRequest(`/assignments/${encodeURIComponent(id)}/answers`, {
    method: "POST",
    body: { sessionLevelId, answer, requestId, minigame },
    schema: gameAnswerSchema,
    signal,
    // 游戏 SDK 默认在 15 秒后释放请求，宿主须先回包以便同一轮重试。
    ...(minigame ? { retry: false, timeoutMs: 10_000 } : {}),
  });
}

export const gameApi = {
  async login(account: string, password: string) {
    const result = await gameRequest<{ token: string; record: { id: string } }>(
      "/api/collections/game_players/auth-with-password",
      {
        publicPath: true,
        method: "POST",
        body: { identity: account.trim().toLowerCase(), password },
        schema: z.object({
          token: z.string(),
          record: z.object({ id: z.string() }),
        }),
      },
    );
    const player = await gameRequest("/me", {
      token: result.token,
      schema: gamePlayerSchema,
    });
    authState.set({ token: result.token, playerId: player.id });
    return player;
  },
  me: (signal?: AbortSignal) =>
    gameRequest("/me", { signal, schema: gamePlayerSchema }),
  home: (signal?: AbortSignal) =>
    gameRequest("/home", {
      signal,
      schema: gameHomeSchema,
      headers: {
        "X-Home-Letter-Templates": "welcome,invitation,announcement,immersive",
      },
    }),
  ackHomeLetter: (
    id: string,
    body: { action: HomeLetterAckResult["lastAction"]; requestId: string },
  ) =>
    gameRequest(`/home-letters/${encodeURIComponent(id)}/ack`, {
      method: "POST",
      body,
      schema: homeLetterAckResultSchema,
    }),
  assignments: (signal?: AbortSignal) =>
    gameRequest("/assignments", {
      signal,
      schema: listOf(gameAssignmentSummarySchema),
    }),
  assignment: (id: string, signal?: AbortSignal) =>
    gameRequest(`/assignments/${encodeURIComponent(id)}`, {
      signal,
      schema: gameAssignmentSchema,
    }),
  start: (id: string, requestId: string) =>
    gameRequest(`/assignments/${encodeURIComponent(id)}/start`, {
      method: "POST",
      body: { requestId },
      schema: gameAssignmentSchema,
    }),
  startMinigameAttempt: (
    id: string,
    sessionLevelId: string,
    requestId: string,
    signal?: AbortSignal,
  ) =>
    gameRequest(`/assignments/${encodeURIComponent(id)}/minigame/start`, {
      method: "POST",
      body: { sessionLevelId, requestId },
      schema: gameMinigameStartSchema,
      signal,
    }),
  answer: submitAnswer,
  submitAnswer,
  rewards: (signal?: AbortSignal) =>
    gameRequest("/rewards", { signal, schema: listOf(gameRewardSchema) }),
  notifications: (signal?: AbortSignal) =>
    gameRequest("/notifications", {
      signal,
      schema: listOf(gameNotificationSchema),
    }),
  mailboxArchive: (
    category: MailboxArchiveCategory,
    cursor: string | null,
    signal?: AbortSignal,
  ) => {
    const query = new URLSearchParams({ category, limit: "24" });
    if (cursor !== null) query.set("cursor", cursor);
    return gameRequest(`/mailbox/archive?${query}`, {
      signal,
      schema: mailboxArchiveSchema.refine((page) => page.category === category),
      retry: false,
    });
  },
  mailboxSessionClue: (assignmentId: string, signal?: AbortSignal) =>
    gameRequest(`/mailbox/session-clues/${encodeURIComponent(assignmentId)}`, {
      signal,
      schema: sessionClueArchiveDetailSchema.refine(
        ({ item }) => item.assignmentId === assignmentId,
      ),
    }),
  readNotification: (id: string) =>
    gameRequest(`/notifications/${encodeURIComponent(id)}/read`, {
      method: "POST",
      body: {},
    }),
  readNotifications: (body: GameNotificationReadAllInput) =>
    gameRequest("/notifications/read-all", {
      method: "POST",
      body,
      schema: gameReadAllSchema,
    }),
  profile: (body: FormData) =>
    gameRequest("/me/profile", {
      method: "PATCH",
      // Text-only edits don't need a multipart upload request.
      body: body.has("avatar") ? body : Object.fromEntries(body),
      schema: gamePlayerSchema,
    }),
  async changePassword(
    oldPassword: string,
    password: string,
    passwordConfirm: string,
  ) {
    const result = await gameRequest("/me/change-password", {
      method: "POST",
      body: { oldPassword, password, passwordConfirm },
      // Replaying a password change after a lost response can reject the old password.
      retry: false,
      schema: z.object({ token: z.string(), player: gamePlayerSchema }),
    });
    authState.set({ token: result.token, playerId: result.player.id });
    return result.player;
  },
};
