import { afterEach, expect, it, vi } from "vitest";
import { LottieCache } from "./lottie-cache";

vi.mock("lottie-web/build/player/lottie_light_canvas", () => ({
  default: { name: "canvas" },
}));
vi.mock("lottie-web/build/player/lottie_light", () => ({
  default: { name: "svg" },
}));

const data = { w: 240, h: 180, fr: 30, ip: 0, op: 30, layers: [{ ty: 4 }] };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("同一地址的并发请求和已解析结果共用一份数据，按模板选择播放器", async () => {
  const fetcher = vi.fn(async () => Response.json(data));
  vi.stubGlobal("fetch", fetcher);
  const cache = new LottieCache();
  const [first, second] = await Promise.all([
    cache.prepare("/one", true).ready,
    cache.prepare("/one", false).ready,
  ]);
  expect(first).toMatchObject({ canvas: true, player: { name: "canvas" } });
  expect(second).toMatchObject({ canvas: false, player: { name: "svg" } });
  expect(first.data).toBe(second.data);
  expect((await cache.prepare("/one", true).ready).data).toBe(first.data);
  expect(fetcher).toHaveBeenCalledOnce();
  cache.clear();
  expect((await cache.prepare("/one", true).ready).data).not.toBe(first.data);
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("每个流程按最近使用顺序最多保留三份，不缓存失败，不跨账号共享", async () => {
  const fetcher = vi.fn(async (_src: string) => Response.json(data));
  fetcher.mockResolvedValueOnce(new Response("invalid"));
  vi.stubGlobal("fetch", fetcher);
  const cache = new LottieCache();
  await expect(cache.prepare("/a", true).ready).rejects.toThrow();
  for (const src of ["/a", "/b", "/c", "/a", "/d", "/a", "/b"])
    await cache.prepare(src, true).ready;
  await new LottieCache().prepare("/a", true).ready;
  expect(fetcher.mock.calls.map(([src]) => src)).toEqual([
    "/a",
    "/a",
    "/b",
    "/c",
    "/d",
    "/b",
    "/a",
  ]);
});

it("预热期间清理会中止传输，旧响应不会污染同地址的新请求", async () => {
  let resolve!: (response: Response) => void;
  const fetcher = vi.fn<typeof fetch>(async () => Response.json(data));
  fetcher.mockImplementationOnce(
    () =>
      new Promise<Response>((done) => {
        resolve = done;
      }),
  );
  vi.stubGlobal("fetch", fetcher);
  const cache = new LottieCache();
  const first = cache.prepare("/one", true);
  await Promise.resolve();
  cache.clear();
  expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
  const next = await cache.prepare("/one", true).ready;
  resolve(Response.json({ ...data, w: 1 }));
  await expect(first.ready).rejects.toMatchObject({ name: "AbortError" });
  expect((await cache.prepare("/one", true).ready).data).toBe(next.data);
  expect(fetcher).toHaveBeenCalledTimes(2);
});
