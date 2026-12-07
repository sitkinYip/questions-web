import { registerUiJsapiHandlers } from "./handlers/ui";
import { createMinigameJsapiRegistry } from "./registry";

export {
  createMinigameJsapiRegistry,
  type MinigameJsapiRegistry,
} from "./registry";
export {
  JSAPI_METHODS,
  JSAPI_VERSION,
  type JsapiErrorCode,
  type JsapiExitOutcome,
  type JsapiHandler,
  type JsapiHostContext,
  type JsapiManifest,
  type JsapiRequestPayload,
  type JsapiResponse,
  type JsapiResult,
} from "./types";

export function createDefaultMinigameJsapiRegistry() {
  const registry = createMinigameJsapiRegistry();
  registerUiJsapiHandlers(registry);
  return registry;
}
