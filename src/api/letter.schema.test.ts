import { describe, expect, it } from "vitest";
import { adaptLetterRecord } from "@/api/letter.adapter";
import { letterRecordSchema, lettersResponseSchema } from "@/api/letter.schema";
import { gameNarrativeSchema } from "@/api/narrative.schema";
import { uiCopy } from "@/config/ui-copy";
import { letterVariants } from "@/domain/letter/types";

describe("PocketBase letter contract", () => {
  it.each(letterVariants)(
    "accepts %s and normalizes nullable fields",
    (type) => {
      const record = letterRecordSchema.parse({
        id: `letter-${type}`,
        from: type,
        type,
        paragraphConfigList: null,
        bgImages: null,
        bgImg: null,
        mainAudio: null,
        speed: null,
        updated: "2026-08-24 12:00:00.000Z",
      });
      const letter = adaptLetterRecord(record);
      expect(letter).toMatchObject({
        variant: type,
        paragraphs: [],
        backgroundImages: [],
        coverImageUrl: undefined,
        typingSpeedMs: 80,
      });
    },
  );

  it("adapts paragraphs and drops unsafe media URLs", () => {
    const record = letterRecordSchema.parse({
      id: "letter-safe",
      from: "traveler",
      type: "modern",
      paragraphConfigList: [
        {
          content: "你好",
          align: "center",
          delay: 300,
          audio: "https://audio.example/voice.mp3",
        },
        {
          content: "仍然安全",
          audio: "javascript:alert(1)",
        },
      ],
      bgImages: ["/paper.jpg", "data:text/html,bad"],
      bgImg: "https://img.example/background.jpg",
      coverImageUrl: "data:text/html,bad",
      mainAudio: "https://audio.example/bgm.mp3",
      speed: 45,
      updated: "2026-08-24 12:00:00.000Z",
    });

    expect(adaptLetterRecord(record)).toMatchObject({
      paragraphs: [
        {
          content: "你好",
          align: "center",
          delayMs: 300,
          audioUrl: "https://audio.example/voice.mp3",
        },
        { content: "仍然安全", audioUrl: undefined },
      ],
      backgroundImages: ["/paper.jpg"],
      coverImageUrl: undefined,
      pageBackgroundUrl: "https://img.example/background.jpg",
      mainAudioUrl: "https://audio.example/bgm.mp3",
      typingSpeedMs: 45,
    });
  });

  it("validates the PocketBase list envelope", () => {
    expect(
      lettersResponseSchema.parse({
        items: [],
        page: 1,
        perPage: 500,
        totalItems: 0,
        totalPages: 0,
      }).items,
    ).toEqual([]);
  });
});

describe("Letter designs across both API contracts", () => {
  it.each([
    ["aurora", "星穹琉璃", "轻触启封星笺"],
    ["editorial", "晨雾画报", "展阅此笺"],
    ["celestial", "星轨鎏金", "启封典藏礼帖"],
  ] as const)(
    "accepts %s with a cover image and supplies its hint",
    (variant, label, hintText) => {
      const coverImageUrl = "https://images.example/cover.jpg";
      const record = letterRecordSchema.parse({
        id: "letter",
        from: "traveler",
        type: variant,
        coverImageUrl,
        updated: "2026-08-24 12:00:00.000Z",
      });

      expect(uiCopy.letterExperience.label(variant)).toBe(label);
      expect(adaptLetterRecord(record)).toMatchObject({
        variant,
        coverImageUrl,
        hintText,
      });
      expect(
        gameNarrativeSchema.parse({
          id: "letter",
          kind: "letter",
          title: "星海来信",
          payload: { variant, coverImageUrl, paragraphs: [] },
        }),
      ).toMatchObject({ payload: { variant, coverImageUrl, hintText } });
    },
  );

  it("handles a null record cover and an unsafe narrative cover", () => {
    const record = letterRecordSchema.parse({
      id: "letter",
      from: "traveler",
      type: "editorial",
      coverImageUrl: null,
      updated: "2026-08-24 12:00:00.000Z",
    });
    expect(adaptLetterRecord(record).coverImageUrl).toBeUndefined();
    expect(
      gameNarrativeSchema.parse({
        id: "letter",
        kind: "letter",
        title: "星海来信",
        payload: {
          variant: "editorial",
          hintText: "打开这封信",
          coverImageUrl: "data:text/html,bad",
          paragraphs: [],
        },
      }),
    ).toMatchObject({
      payload: { coverImageUrl: undefined, hintText: "打开这封信" },
    });
  });
});
