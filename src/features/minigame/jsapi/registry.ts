import {
  isJsapiMethod,
  jsapiError,
  JSAPI_VERSION,
  type JsapiHandler,
  type JsapiHostContext,
  type JsapiManifest,
  type JsapiRequestPayload,
  type JsapiResponse,
  type JsapiResult,
} from "./types";

export class MinigameJsapiRegistry {
  private readonly handlers = new Map<string, JsapiHandler>();

  register(method: string, handler: JsapiHandler): void {
    if (!isJsapiMethod(method))
      throw new Error(`无效的 JSAPI 方法名：${method}`);
    if (this.handlers.has(method))
      throw new Error(`JSAPI 方法已注册：${method}`);
    this.handlers.set(method, handler);
  }

  listMethods(): string[] {
    return Array.from(this.handlers.keys());
  }

  manifest(): JsapiManifest {
    return { version: JSAPI_VERSION, methods: this.listMethods() };
  }

  async dispatch(
    requestId: string,
    payload: JsapiRequestPayload,
    hostContext: JsapiHostContext,
  ): Promise<JsapiResponse> {
    return {
      type: "host:jsapiResponse",
      requestId,
      ...(await this.handle(payload, hostContext)),
    };
  }

  private async handle(
    { method, params }: JsapiRequestPayload,
    hostContext: JsapiHostContext,
  ): Promise<JsapiResult> {
    if (hostContext.closing) return jsapiError("DISALLOWED");
    if (!hostContext.ready) return jsapiError("NOT_READY");
    const handler = this.handlers.get(method);
    if (!handler) return jsapiError("METHOD_NOT_FOUND");
    try {
      return await handler(params, hostContext);
    } catch {
      return jsapiError("INTERNAL_ERROR");
    }
  }
}

export function createMinigameJsapiRegistry(): MinigameJsapiRegistry {
  return new MinigameJsapiRegistry();
}
