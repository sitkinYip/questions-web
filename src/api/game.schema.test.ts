import { describe, expect, it } from "vitest";
import {
  makeAssignment,
  makeHomeLetter,
  makePlayer,
} from "@/test/game-fixtures";
import {
  gameAnswerSchema,
  gameAssignmentSchema,
  gameClueSchema,
  gameHomeLetterSchema,
  gameHomeSchema,
  homeLetterAckResultSchema,
} from "@/api/game.schema";

describe("首页信协议", () => {
  const home = {
    assignments: { items: [] },
    rewards: { items: [] },
    notifications: { items: [] },
  };

  it("旧版首页响应安全补齐空队列，保留新版的服务端顺序", () => {
    expect(gameHomeSchema.parse(home)).toEqual({
      ...home,
      homeLetters: { items: [] },
    });
    const items = [
      makeHomeLetter({ heroType: "lottie", heroUrl: "/stars.json" }),
      makeHomeLetter({
        id: "night",
        template: "invitation",
        themeMode: "dark",
        heroType: "video",
      }),
      makeHomeLetter({
        id: "news",
        template: "announcement",
        themeMode: "light",
      }),
    ];
    expect(
      gameHomeSchema.parse({ ...home, homeLetters: { items } }).homeLetters
        ?.items,
    ).toEqual(items);
    expect(
      gameHomeLetterSchema.safeParse({ ...items[0], dismissible: "false" })
        .success,
    ).toBe(false);
  });

  it("隔离可选段和非法单封，保留其他字段的严格校验", () => {
    for (const homeLetters of [null, {}, [], { items: null }, { items: 3 }])
      expect(
        gameHomeSchema.parse({ ...home, homeLetters }).homeLetters,
      ).toEqual({ items: [] });
    const first = makeHomeLetter({ hideTitle: undefined });
    const last = makeHomeLetter({
      id: "last",
      template: "immersive",
      hideTitle: true,
    });
    const items = [
      first,
      null,
      { ...first, template: "future" },
      { ...last, hideTitle: 1 },
      { ...last, content: "", badgeText: "", subtitle: "" },
      { ...last, title: " " },
      last,
    ];
    expect(
      gameHomeSchema.parse({ ...home, homeLetters: { items } }).homeLetters
        ?.items,
    ).toEqual([{ ...first, hideTitle: false }, last]);
    expect(
      gameHomeLetterSchema.parse({ ...first, hideTitle: true }).hideTitle,
    ).toBe(false);
    for (const key of Object.keys(home))
      expect(
        gameHomeSchema.safeParse({ ...home, [key]: { items: [null] } }).success,
      ).toBe(false);
  });

  it.each([
    "javascript:void(0)",
    "//unsafe.example/",
    "/\\unsafe.example/",
    "/\t/unsafe.example/",
  ])("清除不安全的素材和跳转地址 %s", (url) => {
    expect(
      gameHomeLetterSchema.parse(
        makeHomeLetter({ heroUrl: url, heroPosterUrl: url, actionUrl: url }),
      ),
    ).toMatchObject({
      heroUrl: "",
      heroPosterUrl: "",
      actionUrl: "",
    });
  });

  it("校验回执的动作和浏览次数", () => {
    const result = {
      id: "receipt",
      letterId: "home-welcome",
      viewCount: 1,
      lastViewedAt: "2026-12-09T12:00:00Z",
      lastAction: "dismiss",
      lastRequestId: "request-1",
    };
    expect(homeLetterAckResultSchema.parse(result)).toEqual(result);
    expect(
      homeLetterAckResultSchema.safeParse({ ...result, lastAction: "open" })
        .success,
    ).toBe(false);
    expect(
      homeLetterAckResultSchema.safeParse({ ...result, viewCount: -1 }).success,
    ).toBe(false);
  });
});

const content = {
  title: "线索",
  text: "正文",
  url: "",
  imageUrls: [],
  buttonText: "查看",
};

describe("game clue contract", () => {
  it("accepts question-scoped clues with their concrete session level", () => {
    expect(
      gameClueSchema.parse({
        id: "assignment-clue",
        source: "question",
        definitionId: "common-clue",
        question: "question-1",
        sessionLevel: "session-level-1",
        trigger: "question_completed",
        kind: "text",
        position: 1,
        narrative: "",
        autoPlay: true,
        unlockedAt: "2026-08-31T00:00:00Z",
        content,
      }),
    ).toMatchObject({
      source: "question",
      definitionId: "common-clue",
      question: "question-1",
      sessionLevel: "session-level-1",
    });
  });

  it("normalizes the real legacy session-clue DTO during a rolling deploy", () => {
    expect(
      gameClueSchema.parse({
        id: "legacy-clue",
        sessionLevel: "session-level-1",
        trigger: "level_completed",
        kind: "text",
        position: 0,
        narrative: "",
        autoPlay: false,
        unlockedAt: "2026-08-30T00:00:00Z",
        content,
      }),
    ).toMatchObject({
      id: "legacy-clue",
      source: "session",
      definitionId: "legacy-clue",
      question: "",
    });
  });

  it.each(["letter", "bless"])(
    "rejects %s narratives as common question clues",
    (kind) => {
      expect(
        gameClueSchema.safeParse({
          id: "common-narrative",
          source: "question",
          definitionId: "common-narrative",
          question: "question-1",
          sessionLevel: "session-level-1",
          trigger: "question_completed",
          kind,
          position: 0,
          narrative: "narrative-1",
          autoPlay: false,
          unlockedAt: "2026-08-30T00:00:00Z",
          content,
        }).success,
      ).toBe(false);
    },
  );
});

describe("game answer effects", () => {
  const assignment = {
    ...makeAssignment({ totalLevels: 0, completedLevels: 0 }),
    presentation: {},
    completionTarget: null,
    currentIndex: 0,
    clues: [],
    levels: [],
    serverTime: "2026-08-31T00:00:00Z",
  };
  const base = {
    result: "correct",
    xpDelta: 0,
    rewardIds: [],
    assignment,
    player: makePlayer(),
  };

  it("keeps effects optional for old answer responses", () => {
    expect(gameAnswerSchema.parse(base).effects).toBeUndefined();
  });

  it("validates explicit clue effects", () => {
    expect(
      gameAnswerSchema.parse({
        ...base,
        effects: [{ type: "clue", clueId: "assignment-clue", autoPlay: true }],
      }).effects,
    ).toEqual([{ type: "clue", clueId: "assignment-clue", autoPlay: true }]);
  });
});

describe("game start transition effects", () => {
  const assignment = {
    ...makeAssignment({ totalLevels: 0, completedLevels: 0 }),
    presentation: {},
    completionTarget: null,
    currentIndex: 0,
    clues: [],
    levels: [],
    serverTime: "2026-08-31T00:00:00Z",
  };

  it("keeps transition effects optional for an old server", () => {
    expect(
      gameAssignmentSchema.parse(assignment).transitionEffects,
    ).toBeUndefined();
  });

  it("validates the start-time autoplay snapshot", () => {
    expect(
      gameAssignmentSchema.parse({
        ...assignment,
        transitionEffects: [
          { type: "clue", clueId: "start-clue", autoPlay: false },
        ],
      }).transitionEffects,
    ).toEqual([{ type: "clue", clueId: "start-clue", autoPlay: false }]);
  });
});
