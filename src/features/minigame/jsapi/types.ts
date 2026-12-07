export const JSAPI_VERSION = 1;
export const JSAPI_METHODS = { UI_REQUEST_EXIT: "ui.requestExit" } as const;

const methodName = /^[a-z][a-z0-9]*(?:\.[a-z][a-zA-Z0-9]*)+$/;

export type JsapiManifest = {
  version: typeof JSAPI_VERSION;
  methods: string[];
};

export type JsapiRequestPayload = {
  method: string;
  params?: Record<string, unknown>;
};

const errorMessages = {
  METHOD_NOT_FOUND: "宿主未提供此接口",
  INVALID_PARAMS: "接口参数无效",
  NOT_READY: "小游戏尚未就绪",
  DISALLOWED: "宿主正在关闭小游戏",
  INTERNAL_ERROR: "宿主处理接口请求失败",
};

export type JsapiErrorCode = keyof typeof errorMessages;

export type JsapiResult =
  | { ok: true; data?: Record<string, unknown> }
  | { ok: false; error: { code: JsapiErrorCode; message: string } };

export type JsapiResponse = JsapiResult & {
  type: "host:jsapiResponse";
  requestId: string;
};

export type JsapiExitOutcome = "confirm_shown" | "closed";

export type JsapiHostContext = {
  ready: boolean;
  closing: boolean;
  requestConfirmedExit: () => JsapiExitOutcome;
};

export type JsapiHandler = (
  params: JsapiRequestPayload["params"],
  hostContext: JsapiHostContext,
) => JsapiResult | Promise<JsapiResult>;

export function isJsapiMethod(value: unknown): value is string {
  return (
    typeof value === "string" && value.length <= 80 && methodName.test(value)
  );
}

export function isPlainObject(
  value: unknown,
): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function hasEmptyParams(params: unknown): boolean {
  return (
    params === undefined ||
    (isPlainObject(params) && Reflect.ownKeys(params).length === 0)
  );
}

export function jsapiError(
  code: JsapiErrorCode,
): Extract<JsapiResult, { ok: false }> {
  return { ok: false, error: { code, message: errorMessages[code] } };
}
