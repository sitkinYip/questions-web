import { z } from "zod";
import { sanitizeMediaUrl } from "@/domain/content/parser";
import { isAllowedMinigameUrl } from "@/features/minigame/protocol";
import { extraSchema, extraDisplaySchema } from "./extra.schema";

const extraFields = {
  extra: extraSchema.optional(),
  extraDisplay: extraDisplaySchema.optional(),
};
import type {
  DateDisplayPolicy,
  GameAssignment,
  GamePlayer,
  GameAnswerResult,
  GameReward,
  GameNotification,
  GameAssignmentSummary,
  GameClue,
  GameHome,
  GameHomeLetter,
  HomeLetterAckResult,
  GameMinigameConfig,
  GameMinigameStartResult,
  GameMinigameSubmissionMeta,
  GameNotificationReadAllResult,
  MailboxArchivePage,
  SessionClueArchiveDetail,
  SessionClueArchiveItem,
  StarLetterArchiveItem,
} from "@/api/game.contracts";

const media = z
  .string()
  .transform((value) => (value ? (sanitizeMediaUrl(value) ?? "") : ""));
export const gameRankSchema = z.object({
  id: z.string(),
  order: z.number().int(),
  name: z.string(),
  defaultName: z.string().optional(),
  customTitle: z.string().nullable().optional(),
  minTotalXp: z.number().int(),
  visualConfig: z.unknown(),
});
export const gamePlayerSchema: z.ZodType<GamePlayer> = z.object({
  ...extraFields,
  id: z.string(),
  account: z.string(),
  displayName: z.string(),
  avatar: z.string(),
  mustChangePassword: z.boolean(),
  totalXp: z.number().int().nonnegative(),
  level: gameRankSchema,
  nextLevel: gameRankSchema.nullable(),
});
const presentation = z.object({
  backgroundMode: z.enum(["inherit", "custom", "none"]).optional(),
  hideTitle: z.boolean().optional(),
  bgmMode: z.enum(["inherit", "custom", "silent"]).optional(),
  bgmUrl: media.optional(),
  backgroundUrl: media.optional(),
  completionStyle: z.enum(["normal", "finale"]).optional(),
});
const summary = z.object({
  id: z.string(),
  player: z.string(),
  session: z.string(),
  status: z.enum(["assigned", "active", "completed", "cancelled"]),
  order: z.number(),
  startsAt: z.string(),
  endsAt: z.string(),
  startedAt: z.string(),
  completedAt: z.string(),
  previousAssignment: z.string(),
  title: z.string(),
  description: z.string(),
  minLevel: z.number(),
  maxLevel: z.number().nullable(),
  completedLevels: z.number(),
  totalLevels: z.number(),
});
export const gameAssignmentSummarySchema: z.ZodType<GameAssignmentSummary> =
  summary;
export const minigameEntryUrl = z
  .string()
  .refine((value) =>
    isAllowedMinigameUrl(
      value,
      typeof window === "undefined" ? "" : window.location.origin,
      import.meta.env.VITE_MINIGAME_ALLOWED_ORIGINS,
    ),
  );
export const gameMinigameConfigSchema: z.ZodType<GameMinigameConfig> = z.object(
  {
    entryUrl: minigameEntryUrl,
    slug: z.string(),
    versionHash: z.string(),
    judgeMode: z.enum(["result", "score", "answer"]),
    minScore: z.number().nullable(),
    bgmPolicy: z.enum(["pause_host", "keep_host"]),
    orientation: z.enum(["any", "portrait", "landscape"]),
    allowReplay: z.boolean(),
    actionLabel: z.string(),
    gameConfig: z.record(z.string(), z.unknown()),
  },
);
export const gameMinigameSubmissionMetaSchema: z.ZodType<GameMinigameSubmissionMeta> =
  z.object({
    outcome: z.enum(["passed", "failed"]),
    score: z.number().nullable(),
    summary: z.string(),
    durationMs: z.number().nonnegative().nullable(),
    stats: z.record(z.string(), z.union([z.string(), z.number()])).nullable(),
  });
const startTimes = {
  startedAt: z.iso.datetime({ offset: true }),
  serverTime: z.iso.datetime({ offset: true }),
};
export const gameMinigameStartSchema: z.ZodType<GameMinigameStartResult> =
  z.discriminatedUnion("mode", [
    z.object({
      ...startTimes,
      mode: z.literal("play"),
      attemptToken: z.string().min(1),
      expiresAt: z.iso.datetime({ offset: true }),
    }),
    z.object({
      ...startTimes,
      mode: z.literal("replay"),
      attemptToken: z.null(),
      expiresAt: z.null(),
    }),
  ]);
const question = z.object({
  id: z.string(),
  kind: z.enum(["text", "choice", "minigame"]),
  minigame: gameMinigameConfigSchema.nullable().optional(),
  title: z.string(),
  placeholder: z.string(),
  content: z.array(
    z.object({
      text: z.string(),
      hint: z.string(),
      imageUrl: media,
      imageUrls: z.array(media),
      videoUrl: media,
    }),
  ),
  options: z.array(
    z.object({
      key: z.string(),
      text: z.string(),
      imageUrl: media,
      videoUrl: media,
    }),
  ),
});
const gameClue = z.preprocess(
  (value) => {
    if (!value || typeof value !== "object" || Array.isArray(value))
      return value;
    const clue = { ...(value as Record<string, unknown>) };
    if (!clue.source) clue.source = "session";
    if (!clue.definitionId) clue.definitionId = clue.id;
    if (clue.question === undefined) clue.question = "";
    return clue;
  },
  z.object({
    id: z.string(),
    source: z.enum(["session", "question"]),
    definitionId: z.string().min(1),
    question: z.string(),
    sessionLevel: z.string(),
    trigger: z.enum([
      "start",
      "level_completed",
      "session_completed",
      "manual",
      "question_completed",
    ]),
    kind: z.enum(["text", "image", "video", "link", "letter", "bless"]),
    position: z.number(),
    narrative: z.string(),
    autoPlay: z.boolean(),
    unlockedAt: z.string(),
    content: z.object({
      title: z.string(),
      text: z.string(),
      url: media,
      imageUrls: z.array(media),
      buttonText: z.string(),
      description: z.string().optional(),
      tips: z.string().optional(),
    }),
  }),
);
export const gameClueEffectSchema = z.object({
  type: z.literal("clue"),
  clueId: z.string(),
  autoPlay: z.boolean().optional(),
});
export const gameClueSchema: z.ZodType<GameClue> = gameClue.superRefine(
  (clue, context) => {
    if (clue.source !== "question") return;
    for (const [field, value] of [
      ["question", clue.question],
      ["sessionLevel", clue.sessionLevel],
    ] as const)
      if (!value)
        context.addIssue({
          code: "custom",
          path: [field],
          message: `Question clue requires ${field}`,
        });
    if (clue.trigger !== "question_completed")
      context.addIssue({
        code: "custom",
        path: ["trigger"],
        message: "Question clue requires question_completed",
      });
    if (clue.kind === "letter" || clue.kind === "bless")
      context.addIssue({
        code: "custom",
        path: ["kind"],
        message: "Question clues cannot reference narratives",
      });
  },
);
const dateDisplay: z.ZodType<DateDisplayPolicy> = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("actual") }),
  z.strictObject({ mode: z.literal("hidden") }),
  z.strictObject({
    mode: z.literal("custom"),
    date: z.iso.date().refine((day) => !day.startsWith("0000")),
  }),
]);
const starLetterArchiveItem: z.ZodType<StarLetterArchiveItem> = z.object({
  dateDisplay: dateDisplay.optional(),
  id: z.string().min(1),
  assignmentId: z.string().min(1),
  contentId: z.string().min(1),
  title: z.string(),
  description: z.string(),
  sessionTitle: z.string(),
  sentAt: z.string().min(1),
  origin: z.enum(["grant", "finale"]),
});
const sessionClueArchiveItem: z.ZodType<SessionClueArchiveItem> = z.object({
  dateDisplay: dateDisplay.optional(),
  id: z.string().min(1),
  assignmentId: z.string().min(1),
  clueId: z.string().min(1),
  sessionTitle: z.string(),
  title: z.string(),
  unlockedAt: z.string().min(1),
});
const nextArchiveCursor = z.string().min(1).nullable();
export const mailboxArchiveSchema: z.ZodType<MailboxArchivePage> =
  z.discriminatedUnion("category", [
    z.object({
      category: z.literal("star_letters"),
      items: z.array(starLetterArchiveItem),
      nextCursor: nextArchiveCursor,
    }),
    z.object({
      category: z.literal("session_clues"),
      items: z.array(sessionClueArchiveItem),
      nextCursor: nextArchiveCursor,
    }),
  ]);
export const sessionClueArchiveDetailSchema: z.ZodType<SessionClueArchiveDetail> =
  z
    .object({ item: sessionClueArchiveItem, clue: gameClueSchema })
    .refine(
      ({ item, clue }) =>
        clue.id === item.clueId &&
        clue.source === "session" &&
        clue.kind === "text" &&
        clue.trigger === "session_completed" &&
        !clue.sessionLevel &&
        clue.unlockedAt === item.unlockedAt,
    );
export const gameAssignmentSchema: z.ZodType<GameAssignment> = summary.extend({
  ...extraFields,
  presentation,
  completionTarget: z
    .discriminatedUnion("kind", [
      z.object({ kind: z.literal("narrative"), id: z.string() }),
      z.object({ kind: z.literal("link"), url: media }),
    ])
    .nullable(),
  currentIndex: z.number().int(),
  serverTime: z.string(),
  levels: z.array(
    z.object({
      ...extraFields,
      id: z.string(),
      position: z.number(),
      xp: z.number(),
      autoNext: z.boolean(),
      completedAt: z.string(),
      wrongCount: z.number(),
      cooldownUntil: z.string(),
      locked: z.boolean(),
      presentationOverride: presentation,
      question: question.nullable(),
      lastAnswer: z.string(),
      hasPenalty: z.boolean().optional(),
      lastSubmissionMeta: gameMinigameSubmissionMetaSchema
        .nullable()
        .optional(),
    }),
  ),
  clues: z.array(gameClueSchema),
  transitionEffects: z.array(gameClueEffectSchema).optional(),
});
export const gameAnswerSchema: z.ZodType<GameAnswerResult> = z.object({
  result: z.enum(["correct", "incorrect", "already_completed"]),
  xpDelta: z.number(),
  rewardIds: z.array(z.string()),
  effects: z.array(gameClueEffectSchema).optional(),
  assignment: gameAssignmentSchema,
  player: gamePlayerSchema,
  nextAttemptToken: z.string().nullable().optional(),
  rejectedReason: z.string().optional(),
});
export const gameRewardSchema: z.ZodType<GameReward> = z.object({
  dateDisplay: dateDisplay.optional(),
  id: z.string(),
  player: z.string(),
  assignment: z.string(),
  quantity: z.number(),
  status: z.enum(["available", "redeemed", "voided"]),
  claimDetails: z.string(),
  redeemedAt: z.string(),
  created: z.string(),
  snapshot: z.object({
    id: z.string(),
    name: z.string(),
    image: media,
    description: z.string(),
    claimMethod: z.enum(["staff", "location", "locker"]),
    publicInstructions: z.string(),
  }),
});
export const gameNotificationSchema: z.ZodType<GameNotification> = z.object({
  id: z.string(),
  title: z.string(),
  content: z.string(),
  popupTitle: z.string(),
  buttonText: z.string(),
  sentAt: z.string(),
  readAt: z.string(),
  assignmentId: z.string(),
});
export const listOf = <T>(schema: z.ZodType<T>) =>
  z.object({ items: z.array(schema) });

export const homeLetterDisplaySchema = z.object({
  template: z.enum(["welcome", "invitation", "announcement", "immersive"]),
  hideTitle: z.boolean().default(false),
  themeMode: z.enum(["auto", "dark", "light"]),
  badgeText: z.string(),
  title: z.string(),
  subtitle: z.string(),
  heroType: z.enum(["none", "image", "video", "lottie"]),
  heroUrl: media,
  heroPosterUrl: media,
  heroLoop: z.boolean(),
  content: z.string(),
  buttonText: z.string(),
  actionUrl: media.transform((value) =>
    /^\/%(?:2f|5c)/i.test(value) ? "" : value,
  ),
  dismissible: z.boolean(),
});
export const gameHomeLetterSchema: z.ZodType<GameHomeLetter> =
  homeLetterDisplaySchema
    .extend({ id: z.string().trim().min(1), title: z.string().trim().min(1) })
    .transform((letter) => ({
      ...letter,
      hideTitle: letter.template === "immersive" && letter.hideTitle,
    }))
    .refine(
      (letter) =>
        !letter.hideTitle ||
        (letter.heroType !== "none" && letter.heroUrl !== "") ||
        [letter.content, letter.badgeText, letter.subtitle].some((value) =>
          value.trim(),
        ),
    );

// Rollouts can overlap long-lived tabs. Isolate only this optional section.
const homeLetters = z
  .object({
    items: z.array(z.unknown()).transform((items) =>
      items.flatMap((item) => {
        const parsed = gameHomeLetterSchema.safeParse(item);
        return parsed.success ? [parsed.data] : [];
      }),
    ),
  })
  .catch(() => ({ items: [] }));
export const homeLetterAckResultSchema: z.ZodType<HomeLetterAckResult> =
  z.object({
    id: z.string().min(1),
    letterId: z.string().min(1),
    viewCount: z.number().int().nonnegative(),
    lastViewedAt: z.string(),
    lastAction: z.enum(["cta", "dismiss"]),
    lastRequestId: z.string().min(1),
  });

export const gameHomeSchema: z.ZodType<GameHome> = z.object({
  assignments: listOf(gameAssignmentSummarySchema),
  rewards: listOf(gameRewardSchema),
  notifications: listOf(gameNotificationSchema),
  homeLetters,
});
export const gameReadReceiptSchema = z.object({
  readAt: z.string().min(1),
});
export const gameReadAllSchema: z.ZodType<GameNotificationReadAllResult> =
  listOf(gameReadReceiptSchema.extend({ id: z.string().min(1) }));
