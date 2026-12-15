import { describe, expect, it } from "vitest";
import { allowedPreviewOrigin, previewMessageSchema } from "./protocol";
import { makeHomeLetter } from "@/test/game-fixtures";
const message = {
  type: "sitkin:preview:update",
  version: 1,
  channel: "test",
  revision: 1,
  reset: 0,
  theme: "light",
  state: "unread",
  draft: {
    kind: "notification",
    value: { title: "标题", content: "正文", popupTitle: "", buttonText: "" },
  },
};
describe("editor preview trust boundary", () => {
  it("首页信只接受绝对媒体地址和受控跳转，投放字段不会进入预览", () => {
    const check = (fields: Record<string, unknown>, state = "single") =>
      previewMessageSchema.safeParse({
        ...message,
        state,
        draft: {
          kind: "home_letter",
          value: { ...makeHomeLetter(), ...fields },
        },
      });
    for (const url of [
      "//example.org",
      "/%2Frewards",
      "/%5Cbad",
      "javascript:void(0)",
      "https://user@test/",
      "/a b",
      "/a\\b",
      "rewards",
    ])
      expect(check({ actionUrl: url }).success).toBe(false);
    for (const key of ["heroUrl", "heroPosterUrl"]) {
      expect(check({ [key]: "/asset" }).success).toBe(false);
      expect(check({ [key]: "https://example.test/asset" }).success).toBe(true);
    }
    expect(check({}, "unread").success).toBe(false);
    const parsed = check(
      {
        template: "immersive",
        actionUrl: "/rewards",
        recipientIds: ["private"],
      },
      "queued",
    );
    expect(parsed.success).toBe(true);
    expect(parsed.data?.draft.value).not.toHaveProperty("recipientIds");
  });
  it("accepts only exact configured origins in production", () => {
    expect(allowedPreviewOrigin("https://vae.sitkin.top", false)).toBe(true);
    expect(
      allowedPreviewOrigin("https://vae.sitkin.top.evil.test", false),
    ).toBe(false);
    expect(allowedPreviewOrigin("http://127.0.0.1:5174", false)).toBe(false);
    expect(allowedPreviewOrigin("http://127.0.0.1:5174", true)).toBe(true);
    expect(
      allowedPreviewOrigin(
        "https://admin.example.com",
        false,
        "https://admin.example.com",
      ),
    ).toBe(true);
  });
  it("rejects unknown protocol versions and malformed content", () => {
    expect(previewMessageSchema.safeParse(message).success).toBe(true);
    expect(
      previewMessageSchema.safeParse({ ...message, version: 2 }).success,
    ).toBe(false);
    expect(
      previewMessageSchema.safeParse({
        ...message,
        draft: { kind: "notification", value: { content: [] } },
      }).success,
    ).toBe(false);
    expect(
      previewMessageSchema.safeParse({ ...message, revision: -1 }).success,
    ).toBe(false);
  });
  it("strips unrelated fields and rejects executable media URLs", () => {
    const parsed = previewMessageSchema.parse({ ...message, token: "secret" });
    expect(parsed).not.toHaveProperty("token");
    const draft = {
      kind: "question",
      value: {
        id: "q",
        kind: "text",
        title: "",
        placeholder: "",
        content: [
          {
            text: "",
            hint: "",
            imageUrl: "javascript:alert(1)",
            imageUrls: [],
            videoUrl: "",
          },
        ],
        options: [],
      },
    };
    expect(previewMessageSchema.safeParse({ ...message, draft }).success).toBe(
      false,
    );
  });
});
