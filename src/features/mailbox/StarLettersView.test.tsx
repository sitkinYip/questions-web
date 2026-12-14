import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { StarLettersView } from "./StarLettersView";
import { NotificationLetterView } from "@/features/game/components/NotificationLetter";
import { uiCopy } from "@/config/ui-copy";

describe("mailbox rich summary rendering", () => {
  it("renders highlights and line breaks in star letters without raw markup or nested controls", () => {
    const { container } = render(
      <StarLettersView
        letters={[
          {
            id: "a1:n1",
            assignmentId: "a1",
            contentId: "n1",
            title: "神秘来信",
            description:
              "[[似乎很重要]]\n请到达((目的地||https://example.com))取出柜子的东西后再看{{/pic.png}}",
            sessionTitle: "鬼怪 孤单又灿烂的神",
            sentAt: "2026-12-11T10:29:00.000Z",
            origin: "grant",
          },
          {
            id: "a1:n2",
            assignmentId: "a1",
            contentId: "n2",
            title: "重复标题",
            description: "[[重复标题]]",
            sessionTitle: "某场次",
            sentAt: "2026-12-11T10:25:00.000Z",
            origin: "grant",
          },
          {
            id: "a1:n3",
            assignmentId: "a1",
            contentId: "n3",
            title: "仅图片信笺",
            description: "{{/only.png}}",
            sessionTitle: "某场次",
            sentAt: "2026-12-11T10:20:00.000Z",
            origin: "grant",
          },
        ]}
        onOpen={vi.fn()}
      />,
    );

    const summaries = container.querySelectorAll(".mailbox-row__summary");
    expect(summaries).toHaveLength(1);
    const summary = summaries[0];
    const mark = summary.querySelector("mark");
    expect(mark).not.toBeNull();
    expect(mark?.textContent).toBe("似乎很重要");
    expect(summary.querySelector("br")).not.toBeNull();
    expect(summary.textContent).toContain("请到达目的地取出柜子的东西后再看");
    expect(summary.textContent).not.toContain("[[");
    expect(summary.textContent).not.toContain("]]");
    expect(summary.textContent).not.toContain("https://example.com");
    expect(summary.querySelector("a, img, video")).toBeNull();
  });

  it("renders highlighted inline previews for journey notifications and keeps media fallback", () => {
    const { container } = render(
      <>
        <NotificationLetterView
          note={{
            id: "n-rich",
            title: "星海通知",
            popupTitle: "",
            content:
              "请先查看\n[[重要通知]] ((详情||/profile)) {{/banner.png}} 后再出发",
            buttonText: "收下",
            sentAt: "2026-12-11T10:29:00.000Z",
            readAt: "2026-12-11T10:30:00.000Z",
            assignmentId: "",
          }}
          onRead={vi.fn()}
        />
        <NotificationLetterView
          note={{
            id: "n-media",
            title: "仅图通知",
            popupTitle: "",
            content: "{{/banner.png}}",
            buttonText: "收下",
            sentAt: "2026-12-11T10:20:00.000Z",
            readAt: "2026-12-11T10:30:00.000Z",
            assignmentId: "",
          }}
          onRead={vi.fn()}
        />
      </>,
    );

    const summaries = container.querySelectorAll(".mailbox-row__summary");
    expect(summaries).toHaveLength(2);
    expect(summaries[0].querySelector("mark")?.textContent).toBe("重要通知");
    expect(summaries[0].textContent).toBe("请先查看 重要通知 详情 后再出发");
    expect(summaries[0].querySelector("a, img, video, br")).toBeNull();
    expect(screen.getByText(uiCopy.mailbox.media)).toBeInTheDocument();
  });
});
