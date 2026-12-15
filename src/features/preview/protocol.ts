import {
  gameAssignmentSchema,
  gameMinigameConfigSchema,
  homeLetterDisplaySchema,
} from "@/api/game.schema";
import { gameNarrativeSchema } from "@/api/narrative.schema";
import { z } from "zod";
import { EDITOR_PREVIEW_VERSION } from "@/api/game.contracts";
const text = z.string().max(200_000);
const media = z
  .string()
  .max(8000)
  .refine((value) => {
    if (!value) return true;
    try {
      return ["https:", "http:"].includes(
        new URL(value, window.location.origin).protocol,
      );
    } catch {
      return false;
    }
  });
const block = z.object({
  text,
  hint: text,
  imageUrl: media,
  imageUrls: z.array(media).max(500),
  videoUrl: media,
});
const option = z.object({ key: text, text, imageUrl: media, videoUrl: media });
// Home-letter media is hosted independently. Only actions may be app-relative.
function homeLetterUrl(internal = false) {
  return z
    .string()
    .max(2000)
    .refine((value) => {
      if (!value) return true;
      if (
        /[\s\\]/.test(value) ||
        Array.from(value).some(
          (c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127,
        )
      )
        return false;
      if (internal && /^\/(?!\/|%(?:2f|5c))/i.test(value)) return true;
      return (
        /^https?:\/\/[^/\s@\\?#]+(?:[/?#][^\s\\]*)?$/i.test(value) &&
        URL.canParse(value)
      );
    });
}

const homeLetterDraft = homeLetterDisplaySchema.extend({
  heroUrl: homeLetterUrl(),
  heroPosterUrl: homeLetterUrl(),
  actionUrl: homeLetterUrl(true),
});

export const previewMessageSchema = z
  .object({
    type: z.literal("sitkin:preview:update"),
    version: z.literal(EDITOR_PREVIEW_VERSION),
    channel: z.string().min(1).max(100),
    revision: z.number().int().nonnegative(),
    reset: z.number().int().nonnegative(),
    paused: z.boolean().optional(),
    theme: z.enum(["light", "dark"]),
    state: z.enum([
      "single",
      "queued",
      "unanswered",
      "incorrect",
      "completed",
      "unread",
      "read",
      "popup",
      "available",
      "redeemed",
      "voided",
    ]),
    draft: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("home_letter"), value: homeLetterDraft }),
      z.object({
        kind: z.literal("reward"),
        value: z.object({
          name: text,
          image: media,
          description: text,
          publicInstructions: text,
          claimMethod: z.enum(["staff", "location", "locker"]),
        }),
      }),
      z.object({
        kind: z.literal("session"),
        value: z.object({
          assignment: gameAssignmentSchema,
          narratives: z.array(gameNarrativeSchema),
          issues: z.array(text),
        }),
      }),
      z.object({ kind: z.literal("narrative"), value: gameNarrativeSchema }),
      z.object({
        kind: z.literal("question"),
        value: z.object({
          id: text,
          kind: z.enum(["text", "choice", "minigame"]),
          minigame: gameMinigameConfigSchema.nullable().optional(),
          title: text,
          placeholder: text,
          content: z.array(block).max(500),
          options: z.array(option).max(500),
        }),
      }),
      z.object({
        kind: z.literal("notification"),
        value: z.object({
          title: text,
          content: text,
          popupTitle: text,
          buttonText: text,
        }),
      }),
    ]),
  })
  .refine(
    ({ draft, state }) =>
      (draft.kind === "home_letter") ===
      (state === "single" || state === "queued"),
  );
export type ValidatedPreviewMessage = z.infer<typeof previewMessageSchema>;

export function allowedPreviewOrigin(
  origin: string,
  development: boolean,
  configured = "",
) {
  const allowed = [
    "https://vae.sitkin.top",
    ...configured
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  ];
  if (allowed.includes(origin)) return true;
  if (!development) return false;
  try {
    const url = new URL(origin);
    return (
      url.origin === origin &&
      ["http:", "https:"].includes(url.protocol) &&
      ["localhost", "127.0.0.1", "local.sitkin.top"].includes(url.hostname)
    );
  } catch {
    return false;
  }
}
