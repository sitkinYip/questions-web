import { describe, expect, it, vi } from "vitest";
import {
  gameMinigameConfigSchema,
  gameMinigameStartSchema,
  minigameEntryUrl,
} from "@/api/game.schema";
import { makeMinigameConfig } from "@/test/game-fixtures";
import {
  computeRemainingCooldownMs,
  computeServerTimeOffsetMs,
  isAllowedMinigameUrl,
  parseBootMessage,
  parseGameMessage,
} from "./protocol";

describe("小游戏入口白名单", () => {
  const config = makeMinigameConfig();
  const path = new URL(config.entryUrl).pathname;
  const local = `http://127.0.0.1:5185${path}`;
  const player = "https://sitkin.top";

  it("验证发布目录和显式配置的精确源", () => {
    expect(gameMinigameConfigSchema.parse(config)).toEqual(config);
    expect(isAllowedMinigameUrl(local, player)).toBe(false);
    expect(
      isAllowedMinigameUrl(
        local,
        player,
        " https://qa.example , http://127.0.0.1:5185 ",
      ),
    ).toBe(true);
    expect(isAllowedMinigameUrl(local, player, "http://127.0.0.1:5185/")).toBe(
      false,
    );
    expect(isAllowedMinigameUrl(local, player, "http://127.0.0.1:5184")).toBe(
      false,
    );
  });

  it("始终拒收玩家端同源地址，包括默认游戏域名", () => {
    expect(
      isAllowedMinigameUrl(config.entryUrl, "https://games.sitkin.top"),
    ).toBe(false);
    expect(isAllowedMinigameUrl(`${player}${path}`, player, player)).toBe(
      false,
    );
    vi.stubEnv("VITE_MINIGAME_ALLOWED_ORIGINS", window.location.origin);
    try {
      expect(
        minigameEntryUrl.safeParse(`${window.location.origin}${path}`).success,
      ).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it.each([
    `http://games.sitkin.top${path}`,
    `https://games.sitkin.top.evil.test${path}`,
    `https://user@games.sitkin.top${path}`,
    `https://games.sitkin.top:443${path}`,
    `https://games.sitkin.top/./${path.slice(1)}`,
    `https://games.sitkin.top${path}?v=1`,
    `https://games.sitkin.top${path}#`,
    config.entryUrl.replace("0000000001", "v1"),
    config.entryUrl.replace("star-trail", "A"),
  ])("拒绝不符合发布路径的入口 %s", (url) => {
    expect(isAllowedMinigameUrl(url, player)).toBe(false);
  });
});

describe("小游戏协议 v1", () => {
  const time = "2026-12-04T08:00:00.000Z";

  it("校验启动回执和两个模式的票据", () => {
    const shared = { startedAt: time, serverTime: time };
    expect(
      gameMinigameStartSchema.safeParse({
        ...shared,
        mode: "play",
        attemptToken: "ticket",
        expiresAt: time,
      }).success,
    ).toBe(true);
    expect(
      gameMinigameStartSchema.safeParse({
        ...shared,
        mode: "replay",
        attemptToken: null,
        expiresAt: null,
      }).success,
    ).toBe(true);
    expect(
      gameMinigameStartSchema.safeParse({
        ...shared,
        mode: "replay",
        attemptToken: "ticket",
        expiresAt: time,
      }).success,
    ).toBe(false);
  });

  it("校验握手、能力、提交、退出及事件", () => {
    expect(
      parseBootMessage({ type: "starward:boot", protocolVersion: 1 }),
    ).not.toBeNull();
    expect(
      parseBootMessage({ type: "starward:boot", protocolVersion: 2 }),
    ).toBeNull();
    const ready = {
      type: "game:ready",
      payload: { capabilities: { inGameRetry: true, inGameCooldown: false } },
    };
    expect(parseGameMessage(ready)).toEqual({
      type: "game:ready",
      payload: {
        capabilities: {
          inGameRetry: true,
          inGameCooldown: false,
          customExit: false,
        },
      },
    });
    for (const customExit of [true, false, "true", null, 1]) {
      const message = {
        ...ready,
        payload: {
          capabilities: { ...ready.payload.capabilities, customExit },
        },
      };
      expect(parseGameMessage(message)).toEqual(
        typeof customExit === "boolean" ? message : null,
      );
    }
    expect(
      parseGameMessage({ ...ready, payload: { capabilities: {} } }),
    ).toBeNull();
    const submit = {
      type: "game:submit",
      requestId: "r1",
      payload: { outcome: "passed", score: 99, stats: { shots: 3 } },
    };
    expect(parseGameMessage(submit)).toEqual(submit);
    expect(parseGameMessage({ ...submit, requestId: " " })).toBeNull();
    expect(
      parseGameMessage({
        ...submit,
        payload: { outcome: "passed", durationMs: -1 },
      }),
    ).toBeNull();
    expect(
      parseGameMessage({
        ...submit,
        payload: { outcome: "passed", score: Infinity },
      }),
    ).toBeNull();
    expect(
      parseGameMessage({
        type: "game:exit",
        payload: { reason: "user_cancel" },
      }),
    ).not.toBeNull();
    expect(
      parseGameMessage({
        type: "game:event",
        payload: { name: "round_started" },
      }),
    ).not.toBeNull();
  });

  it("解析 JSAPI 信封并校验请求标识、方法名与纯对象参数", () => {
    const request = {
      type: "game:jsapi",
      requestId: "r".repeat(100),
      payload: { method: `ui.${"a".repeat(77)}`, params: {} },
    };
    expect(parseGameMessage(request)).toEqual(request);
    expect(
      parseGameMessage({ ...request, payload: { method: "ui.requestExit" } }),
    ).toMatchObject({
      type: "game:jsapi",
      payload: { method: "ui.requestExit" },
    });
    for (const requestId of [undefined, "", " ", "r".repeat(101)]) {
      expect(parseGameMessage({ ...request, requestId })).toBeNull();
    }
    for (const method of [
      "exit",
      "ui.RequestExit",
      `${request.payload.method}a`,
    ]) {
      expect(parseGameMessage({ ...request, payload: { method } })).toBeNull();
    }
    for (const params of [[], null, false, "{}", new Date()]) {
      expect(
        parseGameMessage({
          ...request,
          payload: { ...request.payload, params },
        }),
      ).toBeNull();
    }
  });

  it("使用服务器校时并清零到期或无效的冷却", () => {
    const now = Date.parse(time) - 500;
    const offset = computeServerTimeOffsetMs(time, now);
    expect(offset).toBe(500);
    expect(
      computeRemainingCooldownMs("2026-12-04T08:00:02.000Z", offset, now),
    ).toBe(2000);
    expect(computeRemainingCooldownMs(time, offset, now)).toBe(0);
    expect(computeRemainingCooldownMs("2026-02-30T08:00:00.000Z", 0, 0)).toBe(
      0,
    );
    expect(computeRemainingCooldownMs(null, offset, now)).toBe(0);
  });
});
