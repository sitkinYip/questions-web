import { describe, expect, it, vi } from "vitest";
import { createDefaultMinigameJsapiRegistry } from "./index";
import { createMinigameJsapiRegistry } from "./registry";
import { JSAPI_METHODS, type JsapiRequestPayload } from "./types";

const exitMethod = JSAPI_METHODS.UI_REQUEST_EXIT;

function makeHost() {
  return {
    ready: true,
    closing: false,
    requestConfirmedExit: vi.fn(() => "confirm_shown" as const),
  };
}

describe("小游戏 JSAPI 注册表", () => {
  it("登记扩展方法并发布独立的能力清单", async () => {
    const registry = createMinigameJsapiRegistry();
    const host = makeHost();
    const params = { intensity: 1 };
    const handler = vi.fn(async () => ({ ok: true as const }));
    registry.register("haptics.lightTap", handler);
    registry.register("ui.panel.open", () => ({ ok: true }));
    expect(registry.manifest()).toEqual({
      version: 1,
      methods: ["haptics.lightTap", "ui.panel.open"],
    });
    registry.manifest().methods.pop();
    expect(registry.listMethods()).toEqual([
      "haptics.lightTap",
      "ui.panel.open",
    ]);
    await expect(
      registry.dispatch("扩展", { method: "haptics.lightTap", params }, host),
    ).resolves.toEqual({
      type: "host:jsapiResponse",
      requestId: "扩展",
      ok: true,
    });
    expect(handler).toHaveBeenCalledWith(params, host);
  });

  it("拒绝重复登记", () => {
    const registry = createDefaultMinigameJsapiRegistry();
    expect(() => registry.register(exitMethod, () => ({ ok: true }))).toThrow(
      "已注册",
    );
    expect(registry.listMethods()).toEqual([exitMethod]);
  });

  it.each([
    "",
    "requestExit",
    "UI.requestExit",
    "ui.RequestExit",
    "ui..exit",
    "ui.x-y",
    "ui.exit\n",
    `ui.${"a".repeat(78)}`,
  ])("拒绝非法方法名 %j", (method) => {
    const registry = createMinigameJsapiRegistry();
    expect(() => registry.register(method, () => ({ ok: true }))).toThrow(
      "无效",
    );
    expect(registry.listMethods()).toEqual([]);
  });

  it.each([undefined, {}])(
    "退出请求接受省略参数或空对象 %j",
    async (params) => {
      const host = makeHost();
      const registry = createDefaultMinigameJsapiRegistry();
      await expect(
        registry.dispatch("退出", { method: exitMethod, params }, host),
      ).resolves.toEqual({
        type: "host:jsapiResponse",
        requestId: "退出",
        ok: true,
        data: { outcome: "confirm_shown" },
      });
      expect(host.requestConfirmedExit).toHaveBeenCalledOnce();
    },
  );

  it("转发复玩模式的关闭结果", async () => {
    const registry = createDefaultMinigameJsapiRegistry();
    const host = {
      ...makeHost(),
      requestConfirmedExit: vi.fn(() => "closed" as const),
    };
    await expect(
      registry.dispatch("复玩", { method: exitMethod }, host),
    ).resolves.toMatchObject({
      ok: true,
      data: { outcome: "closed" },
    });
    expect(host.requestConfirmedExit).toHaveBeenCalledOnce();
  });

  it.each<{
    payload: JsapiRequestPayload;
    ready?: boolean;
    closing?: boolean;
    code: string;
  }>([
    {
      payload: { method: exitMethod, params: { skipConfirm: true } },
      code: "INVALID_PARAMS",
    },
    {
      payload: { method: exitMethod, params: { skipConfirm: undefined } },
      code: "INVALID_PARAMS",
    },
    { payload: { method: exitMethod }, closing: true, code: "DISALLOWED" },
    { payload: { method: exitMethod }, ready: false, code: "NOT_READY" },
    { payload: { method: "audio.play" }, code: "METHOD_NOT_FOUND" },
  ])(
    "拒绝非法调用并统一回包 $code",
    async ({ payload, ready = true, closing = false, code }) => {
      const registry = createDefaultMinigameJsapiRegistry();
      const host = { ...makeHost(), ready, closing };
      await expect(registry.dispatch("拒绝", payload, host)).resolves.toEqual({
        type: "host:jsapiResponse",
        requestId: "拒绝",
        ok: false,
        error: { code, message: expect.any(String) },
      });
      expect(host.requestConfirmedExit).not.toHaveBeenCalled();
    },
  );

  it("拦截同步异常和异步拒绝，使用统一的错误消息", async () => {
    const registry = createDefaultMinigameJsapiRegistry();
    const host = makeHost();
    host.requestConfirmedExit.mockImplementation(() => {
      throw new Error("同步异常详情");
    });
    registry.register("audio.play", async () => {
      throw new Error("异步异常详情");
    });
    for (const method of [exitMethod, "audio.play"]) {
      await expect(
        registry.dispatch(method, { method }, host),
      ).resolves.toEqual({
        type: "host:jsapiResponse",
        requestId: method,
        ok: false,
        error: { code: "INTERNAL_ERROR", message: "宿主处理接口请求失败" },
      });
    }
  });
});
