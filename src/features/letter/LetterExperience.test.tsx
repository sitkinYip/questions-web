import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isLiteraryVariant,
  literaryLetterVariants,
  type Letter,
  type LetterVariant,
} from "@/domain/letter/types";
import { LetterExperience } from "@/features/letter/LetterExperience";

function makeLetter(variant: LetterVariant): Letter {
  return {
    id: `letter-${variant}`,
    from: variant,
    variant,
    title: `${variant} 来信`,
    description: "跨越时间抵达",
    hintText: "点击开启",
    paragraphs: [
      { content: "第一段内容", align: "left", delayMs: 0 },
      { content: "第二段内容", align: "center", delayMs: 0 },
    ],
    backgroundImages: ["/paper.jpg"],
    typingSpeedMs: 40,
    revision: "r1",
  };
}

const newDesigns = [
  ["aurora", "轻触启封星笺", "配音伴读中", "1 / 1"],
  ["editorial", "展阅此笺", "配音伴读中", "01 / 01"],
  ["celestial", "启封典藏礼帖", "伴读聆听中", "1 / 1"],
  ["celadon", "轻展青笺", "清音伴读中", "01 / 01"],
  ["nocturne", "夜灯展信", "夜读伴声中", "01 / 01"],
  ["postmark", "拆阅来邮", "留声伴读中", "01 / 01"],
] as const;

const sharedCover = {
  badge: "松风寄语",
  seal: "𠮷光邮局",
  footer: "寄自海角",
};

describe("LetterExperience", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each(["modern", "classical", "magic"] as const)(
    "opens and renders the %s presentation",
    (variant) => {
      const { container } = render(
        <MemoryRouter>
          <LetterExperience letter={makeLetter(variant)} returnTo={null} />
        </MemoryRouter>,
      );

      expect(container.querySelector(`.letter-${variant}`)).toBeInTheDocument();
      expect(
        container.querySelector(".letter-envelope-flap"),
      ).toBeInTheDocument();
      expect(container.querySelector(".letter-cover")).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /点击开启/ }));
      expect(
        screen.getByRole("region", { name: `${variant} 来信` }),
      ).toBeInTheDocument();
      expect(
        container.querySelector(".letter-pagination-measure"),
      ).toHaveAttribute(
        "data-flow",
        variant === "classical" ? "vertical" : "horizontal",
      );
      expect(
        container.querySelector(".letter-controls")?.parentElement,
      ).toHaveClass("letter-reader");
      expect(
        container.querySelector(".letter-paper .letter-controls"),
      ).not.toBeInTheDocument();
      expect(
        container.querySelector(".letter-paper header .eyebrow"),
      ).toHaveTextContent(`${variant} letter`);
      expect(
        container.querySelector(".letter-voice-status"),
      ).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "显示全文" }));
      expect(screen.getByText("第一段内容")).toBeInTheDocument();
      expect(screen.getByText("第二段内容")).toBeInTheDocument();
    },
  );

  it.each(newDesigns)(
    "opens the %s cover into a horizontal reader and keeps the show-all action",
    (variant, hint, _voice, pageLabel) => {
      const letter = {
        ...makeLetter(variant),
        title: "一封星海来信",
        hintText: "",
      };
      const { container } = render(
        <LetterExperience
          letter={letter}
          returnTo="/notifications?tab=stars"
        />,
      );

      expect(
        container.querySelector(".letter-envelope"),
      ).not.toBeInTheDocument();
      expect(screen.getByRole("link", { name: "返回" })).toHaveAttribute(
        "href",
        "/notifications?tab=stars",
      );
      fireEvent.click(screen.getByRole("button", { name: new RegExp(hint) }));
      expect(
        screen.getByRole("heading", { name: "一封星海来信" }),
      ).toBeInTheDocument();
      expect(
        container.querySelector(".letter-page .eyebrow"),
      ).not.toBeInTheDocument();
      expect(container.querySelector(".letter-paper-current")).toHaveAttribute(
        "data-swipe-axis",
        "vertical",
      );
      expect(
        container.querySelector(".letter-pagination-measure"),
      ).toHaveAttribute("data-flow", "horizontal");
      expect(screen.getByLabelText("第 1 页，共 1 页")).toHaveTextContent(
        pageLabel,
      );

      fireEvent.click(screen.getByRole("button", { name: "显示全文" }));
      expect(screen.getByText("第一段内容")).toBeInTheDocument();
      expect(screen.getByText("第二段内容")).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "显示全文" }),
      ).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "收起信件" }));
      expect(
        screen.getByRole("button", { name: new RegExp(hint) }),
      ).toBeInTheDocument();
    },
  );

  it.each([
    {
      coverImageUrl: "/cover.jpg",
      backgroundImages: ["/paper.jpg"],
      pageBackgroundUrl: "/page.jpg",
      expected: "/cover.jpg",
    },
    {
      backgroundImages: ["/paper.jpg"],
      pageBackgroundUrl: "/page.jpg",
      expected: "/paper.jpg",
    },
    {
      backgroundImages: [],
      pageBackgroundUrl: "/page.jpg",
      expected: "/page.jpg",
    },
    { backgroundImages: [], expected: undefined },
  ])("chooses the editorial cover $expected", ({ expected, ...media }) => {
    const letter = { ...makeLetter("editorial"), ...media };
    const { container } = render(
      <LetterExperience letter={letter} returnTo={null} />,
    );
    const coverImage = container.querySelector(".letter-cover-image");

    if (expected) {
      expect(coverImage).toHaveAttribute("src", expected);
    } else {
      expect(coverImage).not.toBeInTheDocument();
      expect(
        container.querySelector(".letter-editorial-frame"),
      ).toHaveAttribute("data-has-image", "false");
    }
    expect(
      container.querySelector(".letter-editorial-stamp"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /点击开启/ }));
    const paperImage = container.querySelector(
      ".letter-paper-current .letter-paper-image",
    );
    const paperImageUrl =
      letter.backgroundImages[0] || letter.pageBackgroundUrl;
    if (paperImageUrl) {
      expect(paperImage).toHaveAttribute("src", paperImageUrl);
    } else {
      expect(paperImage).not.toBeInTheDocument();
    }
  });

  it("falls back through the editorial images when a load fails", () => {
    const letter = {
      ...makeLetter("editorial"),
      coverImageUrl: "/cover.jpg",
      pageBackgroundUrl: "/page.jpg",
    };
    const { container } = render(
      <LetterExperience letter={letter} returnTo={null} />,
    );
    const cover = () => container.querySelector(".letter-cover-image");
    for (const src of ["/cover.jpg", "/paper.jpg", "/page.jpg"]) {
      const current = cover();
      expect(current).toHaveAttribute("src", src);
      fireEvent.error(current!);
    }
    expect(cover()).not.toBeInTheDocument();
    expect(
      container.querySelector(".letter-editorial-stamp"),
    ).toBeInTheDocument();
  });

  it.each([
    ["celadon", ".letter-celadon-window", ".letter-celadon-rule"],
    ["nocturne", ".letter-nocturne-arch", ".letter-nocturne-moon"],
    ["postmark", ".letter-postage", ".letter-postmark-seal"],
  ] as const)(
    "%s 封面逐级回退到画心线稿，装饰不干扰读屏",
    (variant, frame, mark) => {
      const letter = {
        ...makeLetter(variant),
        title: "山海来信",
        coverImageUrl: "/cover.jpg",
        pageBackgroundUrl: "/page.jpg",
      };
      const { container } = render(
        <LetterExperience letter={letter} returnTo={null} />,
      );
      const cover = screen.getByRole("button", {
        name: "山海来信 跨越时间抵达 点击开启",
      });
      expect(cover).toHaveAttribute("type", "button");
      expect(cover.tabIndex).toBe(0);
      const picture = cover.querySelector(`${frame} .letter-picture`)!;
      expect(picture).toHaveAttribute("aria-hidden", "true");
      for (const src of ["/cover.jpg", "/paper.jpg", "/page.jpg"]) {
        const image = picture.querySelector("img")!;
        expect(image).toHaveAttribute("src", src);
        expect(image).toHaveAttribute("alt", "");
        expect(image).toHaveAttribute(
          "referrerpolicy",
          "strict-origin-when-cross-origin",
        );
        fireEvent.error(image);
      }
      expect(picture.querySelector("img")).toBeNull();
      expect(picture.querySelector("svg")).toHaveAttribute(
        "aria-hidden",
        "true",
      );
      fireEvent.click(cover);
      expect(container.querySelector(`header ${mark}`)).toHaveAttribute(
        "aria-hidden",
        "true",
      );
      expect(
        screen.getByRole("region", { name: letter.title }),
      ).toContainElement(screen.getByRole("heading", { name: letter.title }));
      expect(
        container.querySelector(".letter-pagination-measure"),
      ).toHaveAttribute("aria-hidden", "true");
    },
  );

  it.each([
    ["𠮷日来信", "𠮷"],
    ["  ", "笺"],
    [undefined, "笺"],
  ] as const)("青瓷封面与页眉用标题 %s 的首字落印", (title, initial) => {
    const letter = { ...makeLetter("celadon"), title, backgroundImages: [] };
    const { container } = render(
      <LetterExperience letter={letter} returnTo={null} />,
    );
    expect(screen.getByText("星海素笺")).toBeInTheDocument();
    expect(screen.getByText("青瓷松烟")).toBeInTheDocument();
    expect(container.querySelector(".letter-celadon-seal")).toHaveTextContent(
      initial,
    );
    fireEvent.click(screen.getByRole("button", { name: /点击开启/ }));
    expect(
      container.querySelector("header .letter-celadon-seal"),
    ).toHaveTextContent(initial);
  });

  it.each([
    {
      coverMeta: sharedCover,
      badge: "松风寄语",
      seal: "𠮷",
      footer: "寄自海角",
    },
    {
      coverMeta: { badge: "", seal: "  ", footer: "" },
      badge: "星海素笺",
      seal: "山",
      footer: "青瓷松烟",
    },
  ])(
    "青瓷题签、落款与两处方印同步，印字只取首码点 $seal",
    ({ coverMeta, badge, seal, footer }) => {
      const letter = {
        ...makeLetter("celadon"),
        title: " 山海来信",
        hintText: "",
        coverMeta,
      };
      const { container } = render(
        <LetterExperience letter={letter} returnTo={null} />,
      );
      const cover = screen.getByRole("button", { name: /轻展青笺/ });
      expect(cover.querySelector(".letter-celadon-slip")).toHaveTextContent(
        badge,
      );
      expect(cover.querySelector(".letter-cover-note")).toHaveTextContent(
        footer,
      );
      expect(cover.querySelector(".letter-celadon-seal")?.textContent).toBe(
        seal,
      );
      fireEvent.click(cover);
      expect(
        container.querySelector("header .letter-celadon-seal")?.textContent,
      ).toBe(seal);
    },
  );

  const postalDefaults = {
    badge: "航空邮简",
    seal: "星海邮驿",
    footer: "星海实寄",
    lead: "一封跨越山海的来信",
    route: "星海驿站 · 亲启",
    stampCenter: "STARWARD",
    stampBottom: "实寄信笺",
  };
  const postalCover = {
    ...sharedCover,
    lead: "从海角寄一阵风",
    route: "海角灯塔 · 亲启",
    stampCenter: "LIGHTHOUSE",
    stampBottom: "海岛专递",
  };
  it.each([
    { name: "缺省", coverMeta: undefined, expected: postalDefaults },
    {
      name: "空串",
      coverMeta: Object.fromEntries(
        Object.keys(postalDefaults).map((key) => [key, ""]),
      ),
      expected: postalDefaults,
    },
    { name: "自定义", coverMeta: postalCover, expected: postalCover },
  ])(
    "远方来邮渲染$name文案并在展卷后保留三行邮戳",
    ({ coverMeta, expected }) => {
      const letter = { ...makeLetter("postmark"), hintText: "", coverMeta };
      const { container } = render(
        <LetterExperience letter={letter} returnTo={null} />,
      );
      const cover = screen.getByRole("button", { name: /拆阅来邮/ });
      expect(container.querySelector(".letter-postal-lead")).toHaveTextContent(
        expected.lead,
      );
      expect(
        cover.querySelector(".letter-postal-route > :first-child"),
      ).toHaveTextContent(expected.badge);
      expect(
        cover.querySelector(".letter-postal-route > :last-child"),
      ).toHaveTextContent(expected.route);
      expect(cover.querySelector(".letter-cover-note")).toHaveTextContent(
        expected.footer,
      );
      const lines = [expected.seal, expected.stampCenter, expected.stampBottom];
      const stamp = (parent: string) =>
        Array.from(
          container.querySelectorAll(`${parent} .letter-postmark-seal text`),
          (line) => line.textContent,
        );
      expect(stamp(".letter-cover")).toEqual(lines);
      fireEvent.click(cover);
      expect(stamp("header")).toEqual(lines);
    },
  );

  it.each(newDesigns)(
    "shows %s voice status only during narration and restores BGM volume",
    async (variant, _hint, voiceStatus) => {
      vi.useFakeTimers();
      const bgm = {
        paused: false,
        volume: 1,
        play: vi.fn(() => Promise.resolve()),
        pause: vi.fn(),
      };
      const voice = {
        onended: null as (() => void) | null,
        play: vi.fn(() => Promise.resolve()),
        pause: vi.fn(),
      };
      vi.stubGlobal(
        "Audio",
        vi.fn(function (url: string) {
          return url === "/bgm.mp3" ? bgm : voice;
        }),
      );
      const letter = {
        ...makeLetter(variant),
        mainAudioUrl: "/bgm.mp3",
        paragraphs: [
          {
            content: "一段配音正文",
            align: "left" as const,
            delayMs: 300,
            audioUrl: "/voice.mp3",
          },
        ],
      };
      const { container } = render(
        <LetterExperience letter={letter} returnTo={null} />,
      );
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: /点击开启/ }));
      });
      const controls = container.querySelector(".letter-controls");
      const audio = screen.getByRole("button", { name: "暂停背景音乐" });
      expect(audio).toHaveClass("letter-audio");
      expect(controls).toContainElement(audio);
      expect(controls).toContainElement(
        screen.getByRole("button", { name: "收起信件" }),
      );
      expect(screen.queryByText(voiceStatus)).not.toBeInTheDocument();
      expect(bgm.volume).toBe(0.5);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(300);
      });
      expect(voice.play).toHaveBeenCalledOnce();
      expect(screen.getByRole("status")).toHaveTextContent(voiceStatus);
      expect(container.querySelector(".letter-paper-current")).toContainElement(
        screen.getByRole("status"),
      );
      expect(bgm.volume).toBe(0.18);

      fireEvent.click(screen.getByRole("button", { name: "显示全文" }));
      expect(screen.getByText("一段配音正文")).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "显示全文" }),
      ).not.toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveTextContent(voiceStatus);
      act(() => voice.onended?.());
      expect(screen.queryByText(voiceStatus)).not.toBeInTheDocument();
      expect(bgm.volume).toBe(0.5);
      fireEvent.click(audio);
      expect(bgm.pause).toHaveBeenCalledOnce();
      expect(screen.getByRole("button", { name: "播放背景音乐" })).toBe(audio);
    },
  );

  it("shows the return action only while the envelope is closed", () => {
    render(
      <MemoryRouter>
        <LetterExperience letter={makeLetter("modern")} returnTo="/?qa=11" />
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: "← 返回冒险" })).toHaveAttribute(
      "href",
      "/?qa=11",
    );
    fireEvent.click(screen.getByRole("button", { name: /点击开启/ }));
    expect(
      screen.queryByRole("link", { name: "← 返回冒险" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "收起信件" }));
    expect(
      screen.getByRole("link", { name: "← 返回冒险" }),
    ).toBeInTheDocument();
  });

  it.each(["promise", "legacy", "silent"] as const)(
    "handles BGM playback and blocked retries with a %s play result",
    async (mode) => {
      class MockAudio {
        paused = true;
        play = vi.fn((): Promise<void> | void => {
          if (mode !== "silent") this.paused = false;
          if (mode === "promise") return Promise.resolve();
        });
        pause = vi.fn(() => {
          this.paused = true;
        });
      }
      const bgm = new MockAudio();
      vi.stubGlobal(
        "Audio",
        vi.fn(function () {
          return bgm;
        }),
      );
      const letter = { ...makeLetter("modern"), mainAudioUrl: "/bgm.mp3" };
      render(<LetterExperience letter={letter} returnTo={null} />);

      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: /点击开启/ }));
        expect(bgm.play).toHaveBeenCalledOnce();
      });
      if (mode === "silent") {
        expect(
          screen.getByRole("button", { name: "播放背景音乐" }),
        ).toBeInTheDocument();
        return;
      }

      const audio = screen.getByRole("button", { name: "暂停背景音乐" });
      expect(audio).toHaveClass("letter-audio");
      expect(audio.closest(".letter-controls")).toBeNull();
      fireEvent.click(audio);
      bgm.play.mockImplementationOnce(() =>
        Promise.reject(new DOMException("blocked", "NotAllowedError")),
      );
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "播放背景音乐" }));
      });
      expect(
        screen.getByRole("button", { name: "播放背景音乐" }),
      ).toBeInTheDocument();
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "播放背景音乐" }));
      });
      expect(
        screen.getByRole("button", { name: "暂停背景音乐" }),
      ).toBeInTheDocument();
    },
  );

  it.each([
    "modern",
    "aurora",
    "editorial",
    "celestial",
    ...literaryLetterVariants,
  ] as const)(
    "locks %s page turns while typing, then unlocks swipe and keyboard turns",
    async (variant) => {
      vi.useFakeTimers();
      vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
        width: 300,
        height: 120,
        top: 0,
        right: 300,
        bottom: 120,
        left: 0,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      });
      vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(
        300,
      );
      vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(
        120,
      );
      vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(
        300,
      );
      vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(
        function (this: HTMLElement) {
          return this.classList.contains("letter-pagination-measure") &&
            (this.textContent?.length ?? 0) > 6
            ? 240
            : 100;
        },
      );
      const letter = makeLetter(variant);
      letter.paragraphs = [
        { content: "一二三四五六七八九十十一十二", align: "left", delayMs: 0 },
      ];
      letter.typingSpeedMs = 10_000;
      const { container } = render(
        <MemoryRouter>
          <LetterExperience letter={letter} returnTo={null} />
        </MemoryRouter>,
      );

      fireEvent.click(screen.getByRole("button", { name: /点击开启/ }));
      const nextButton = screen.getByRole("button", { name: "下一页" });
      const firstPage = container.querySelector<HTMLElement>(
        ".letter-paper-current",
      );
      expect(nextButton).toBeDisabled();
      expect(firstPage).toHaveAttribute("data-swipe-enabled", "false");

      fireEvent.click(screen.getByRole("button", { name: "显示全文" }));
      expect(nextButton).toBeEnabled();
      expect(firstPage).toHaveAttribute("data-swipe-enabled", "true");
      fireEvent.pointerDown(firstPage!, {
        pointerId: 1,
        pointerType: "touch",
        isPrimary: true,
        clientX: 150,
        clientY: 100,
      });
      fireEvent.pointerUp(firstPage!, {
        pointerId: 1,
        pointerType: "touch",
        isPrimary: true,
        clientX: 150,
        clientY: 20,
      });

      expect(screen.getByLabelText(/第 2 页/)).toBeInTheDocument();
      if (variant === "editorial" || isLiteraryVariant(variant)) {
        expect(screen.getByLabelText("第 2 页，共 3 页")).toHaveTextContent(
          "02 / 03",
        );
      }
      expect(
        container.querySelector(".letter-paper-turning"),
      ).toBeInTheDocument();
      expect(container.querySelector(".letter-paper-curl")).toBeInTheDocument();
      expect(container.querySelectorAll(".letter-paper")).toHaveLength(2);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(920);
      });
      fireEvent.keyDown(document, { key: "ArrowLeft" });
      expect(screen.getByLabelText(/第 1 页/)).toBeInTheDocument();
    },
  );

  it("measures pagination without animation transforms changing page boundaries", async () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      width: 282,
      height: 100,
      top: 0,
      right: 282,
      bottom: 100,
      left: 0,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(
      function (this: HTMLElement) {
        return this.classList.contains("letter-pagination-measure")
          ? Number.parseFloat(this.style.width) || 0
          : 300;
      },
    );
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(
      function (this: HTMLElement) {
        return this.classList.contains("letter-pagination-measure")
          ? Number.parseFloat(this.style.height) || 0
          : 120;
      },
    );
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(300);
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(
      function (this: HTMLElement) {
        const length = this.textContent?.length ?? 0;
        if (length <= 4) return 90;
        if (length <= 8) return 110;
        return 130;
      },
    );
    const letter = makeLetter("magic");
    letter.paragraphs = [
      { content: "一二三四五六七八九十十一十二", align: "left", delayMs: 0 },
    ];
    letter.typingSpeedMs = 10_000;

    render(
      <MemoryRouter>
        <LetterExperience letter={letter} returnTo={null} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: /点击开启/ }));

    expect(
      await screen.findByLabelText("第 1 页，共 2 页"),
    ).toBeInTheDocument();
  });

  it("pauses typing until an automatic page turn finishes", async () => {
    vi.useFakeTimers();
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(300);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(120);
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(300);
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(
      function (this: HTMLElement) {
        return this.classList.contains("letter-pagination-measure") &&
          (this.textContent?.length ?? 0) > 6
          ? 240
          : 100;
      },
    );
    const letter = makeLetter("magic");
    letter.paragraphs = [
      { content: "一二三四五六七八九十十一十二", align: "left", delayMs: 0 },
    ];
    letter.typingSpeedMs = 10;
    const { container } = render(
      <MemoryRouter>
        <LetterExperience letter={letter} returnTo={null} />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /点击开启/ }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    for (let index = 0; index < 6; index += 1) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10);
      });
    }
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(container.querySelector(".letter-paper-turning")).toHaveTextContent(
      "一二三四五六",
    );
    expect(
      container.querySelector(".letter-paper-current .letter-paragraphs"),
    ).toHaveTextContent("");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(900);
    });
    expect(
      container.querySelector(".letter-paper-current .letter-paragraphs"),
    ).toHaveTextContent("");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(20);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(
      container.querySelector(".letter-paper-current .letter-paragraphs"),
    ).toHaveTextContent("七");
  });

  it.each([false, true])(
    "waits for the current paragraph voice (legacy play: %s)",
    async (legacyPlay) => {
      vi.useFakeTimers();
      const voices = [0, 1].map(() => ({
        onabort: null as (() => void) | null,
        onended: null as (() => void) | null,
        onerror: null as (() => void) | null,
        pause: vi.fn(),
        play: vi.fn(() => (legacyPlay ? undefined : Promise.resolve())),
        volume: 1,
      }));
      let voiceIndex = 0;
      function MockAudio() {
        return voices[voiceIndex++] as unknown as HTMLAudioElement;
      }
      vi.stubGlobal("Audio", vi.fn(MockAudio));
      const letter = makeLetter("magic");
      letter.paragraphs = [
        {
          content: "甲",
          align: "left",
          delayMs: 0,
          audioUrl: "/voice-one.mp3",
        },
        {
          content: "乙",
          align: "left",
          delayMs: 0,
          audioUrl: "/voice-two.mp3",
        },
      ];
      letter.typingSpeedMs = 10;
      const { container } = render(
        <MemoryRouter>
          <LetterExperience letter={letter} returnTo={null} />
        </MemoryRouter>,
      );

      fireEvent.click(screen.getByRole("button", { name: /点击开启/ }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5_000);
      });

      expect(
        Array.from(
          container.querySelectorAll(
            ".letter-paper-current .letter-paragraphs p",
          ),
          (paragraph) => paragraph.textContent,
        ),
      ).toEqual(["甲", ""]);
      expect(voiceIndex).toBe(1);
      expect(voices[0].pause).not.toHaveBeenCalled();

      await act(async () => voices[0].onended?.());
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });

      expect(voiceIndex).toBe(2);
      expect(voices[1].play).toHaveBeenCalledOnce();
      expect(voices[0].pause).not.toHaveBeenCalled();
    },
  );
});
