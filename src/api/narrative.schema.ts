import { z } from "zod";
import { letterCoverMetaSchema } from "@/api/letter.schema";
import { uiCopy } from "@/config/ui-copy";
import { sanitizeMediaUrl } from "@/domain/content/parser";
import { letterVariants } from "@/domain/letter/types";

const media = z
  .string()
  .optional()
  .transform((value) =>
    value ? sanitizeMediaUrl(value) || undefined : undefined,
  );
const line = z.object({
  text: z.string(),
  audioUrl: media,
  durationMs: z.number().nonnegative().default(3000),
});
export const gameNarrativeSchema = z.discriminatedUnion("kind", [
  z.object({
    id: z.string(),
    kind: z.literal("letter"),
    title: z.string(),
    payload: z
      .object({
        from: z.string().default(""),
        variant: z.enum(letterVariants),
        description: z.string().optional(),
        hintText: z.string().optional(),
        coverMeta: letterCoverMetaSchema,
        paragraphs: z.array(
          z.object({
            content: z.string(),
            align: z
              .enum(["left", "center", "right", "top", "bottom"])
              .default("left"),
            delayMs: z.number().nonnegative().default(0),
            audioUrl: media,
          }),
        ),
        backgroundImages: z
          .array(z.string().transform((url) => sanitizeMediaUrl(url) || ""))
          .default([]),
        coverImageUrl: media,
        pageBackgroundUrl: media,
        mainAudioUrl: media,
        typingSpeedMs: z.number().positive().default(60),
      })
      .transform((payload) => ({
        ...payload,
        hintText:
          payload.hintText?.trim() ||
          uiCopy.letterExperience.variants[payload.variant]?.openHint ||
          uiCopy.gameNarrativePage.openHint,
      })),
  }),
  z.object({
    id: z.string(),
    kind: z.literal("bless"),
    title: z.string(),
    payload: z.object({
      from: z.string().default(""),
      phrases: z.array(line),
      closingLines: z.array(line).default([]),
      mainAudioUrl: media,
    }),
  }),
]);
