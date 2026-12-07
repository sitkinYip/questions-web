import type { MinigameJsapiRegistry } from "../registry";
import { hasEmptyParams, jsapiError, JSAPI_METHODS } from "../types";

export function registerUiJsapiHandlers(registry: MinigameJsapiRegistry): void {
  registry.register(JSAPI_METHODS.UI_REQUEST_EXIT, (params, hostContext) => {
    if (!hasEmptyParams(params)) return jsapiError("INVALID_PARAMS");
    return { ok: true, data: { outcome: hostContext.requestConfirmedExit() } };
  });
}
