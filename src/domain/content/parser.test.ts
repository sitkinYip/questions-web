import { describe, expect, it } from "vitest";
import {
  classifySafeUrl,
  legacyPreviewPlainText,
  parseLegacyContent,
  parseLegacyPreview,
  withSafeQuery,
} from "@/domain/content/parser";

describe("legacy content parser", () => {
  it("parses every supported legacy marker into structured segments", () => {
    expect(
      parseLegacyContent(
        "普通[[高亮]]\n((站内信||/letter?from=test)) {{https://img.example/a.jpg}} <<https://video.example/a.mp4||https://img.example/poster.jpg>>",
      ),
    ).toEqual([
      { type: "text", content: "普通" },
      { type: "highlight", content: "高亮" },
      { type: "break" },
      {
        type: "link",
        content: "站内信",
        href: "/letter?from=test",
        target: "internal",
      },
      { type: "text", content: " " },
      { type: "image", url: "https://img.example/a.jpg" },
      { type: "text", content: " " },
      {
        type: "video",
        url: "https://video.example/a.mp4",
        poster: "https://img.example/poster.jpg",
      },
    ]);
  });

  it("classifies root-relative and HTTP links but rejects unsafe schemes", () => {
    expect(classifySafeUrl("/letter")).toEqual({
      href: "/letter",
      target: "internal",
    });
    expect(classifySafeUrl("https://sitkin.top/path")?.target).toBe("external");
    expect(classifySafeUrl("javascript:alert(1)")).toBeNull();
    expect(classifySafeUrl("//evil.example/path")).toBeNull();
    expect(classifySafeUrl("data:text/html,unsafe")).toBeNull();
  });

  it("encodes non-ASCII media paths without changing safe filename characters", () => {
    expect(
      parseLegacyContent(
        "{{https://sitkin-cdn.oss-cn-heyuan.aliyuncs.com/api.sitkin.top/images/微信图片_20260308181134_3_3.jpg}}",
      ),
    ).toEqual([
      {
        type: "image",
        url: "https://sitkin-cdn.oss-cn-heyuan.aliyuncs.com/api.sitkin.top/images/%E5%BE%AE%E4%BF%A1%E5%9B%BE%E7%89%87_20260308181134_3_3.jpg",
      },
    ]);
  });

  it("adds encoded query values only to safe URLs", () => {
    expect(withSafeQuery("/bless?from=quest", { returnTo: "/?qa=52" })).toEqual(
      {
        href: "/bless?from=quest&returnTo=%2F%3Fqa%3D52",
        target: "internal",
      },
    );
    expect(withSafeQuery("javascript:alert(1)", { returnTo: "/" })).toBeNull();
  });

  it("keeps unsafe link labels as text and drops unsafe media", () => {
    expect(
      parseLegacyContent(
        "((仍可阅读||javascript:alert(1))){{javascript:alert(1)}}<<data:text/html,bad>>",
      ),
    ).toEqual([{ type: "text", content: "仍可阅读" }]);
  });

  it("parses multiline star letter preview spans with highlights and stripped media", () => {
    const spans = parseLegacyPreview(
      "{{/cover.png}}\n[[似乎很重要]]\r\n\r\n请到达((目的地||https://example.com))取出柜子的东西后再看<<https://video.example/a.mp4>>",
      { preserveLineBreaks: true },
    );
    expect(spans).toEqual([
      { text: "似乎很重要", highlight: true },
      { text: "\n请到达目的地取出柜子的东西后再看", highlight: false },
    ]);
    expect(legacyPreviewPlainText(spans)).toBe(
      "似乎很重要\n请到达目的地取出柜子的东西后再看",
    );
  });

  it("splits multiline highlights cleanly and drops whitespace-only highlights", () => {
    expect(
      parseLegacyPreview("[[第一行\n第二行]]\n前[[   ]]后{{/img.png}}尾", {
        preserveLineBreaks: true,
      }),
    ).toEqual([
      { text: "第一行", highlight: true },
      { text: "\n", highlight: false },
      { text: "第二行", highlight: true },
      { text: "\n前 后 尾", highlight: false },
    ]);
  });

  it("collapses journey notification previews to inline highlighted spans with safe length truncation", () => {
    const spans = parseLegacyPreview(
      "信件\r\n[[关键]]((查看||/profile)){{/photo.png}}<<https://media.example/reply.mp4||/cover.png>> 后续",
      { preserveLineBreaks: false, maxLength: 160 },
    );
    expect(spans).toEqual([
      { text: "信件 ", highlight: false },
      { text: "关键", highlight: true },
      { text: "查看 后续", highlight: false },
    ]);
    expect(legacyPreviewPlainText(spans)).toBe("信件 关键查看 后续");

    // 仅媒体返回空数组，便于业务层回退占位提示
    expect(parseLegacyPreview("{{/photo.png}}", { maxLength: 160 })).toEqual(
      [],
    );

    // 长度截断不切碎代理对且清理尾部空白
    const truncated = parseLegacyPreview("甲乙 [[🌟星光]]", {
      preserveLineBreaks: false,
      maxLength: 4,
    });
    expect(truncated).toEqual([{ text: "甲乙", highlight: false }]);

    const emojiBoundary = parseLegacyPreview("甲[[🌟星光]]", {
      preserveLineBreaks: false,
      maxLength: 2,
    });
    expect(emojiBoundary).toEqual([{ text: "甲", highlight: false }]);
  });
});
