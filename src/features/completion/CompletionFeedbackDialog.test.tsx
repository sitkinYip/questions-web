import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CompletionFeedbackDialog } from "./CompletionFeedbackDialog";

function CompletionExample({ variant }: { variant: "final" | "multi" }) {
  const [open, setOpen] = useState(true);
  return (
    <CompletionFeedbackDialog
      variant={open ? variant : null}
      completedCount={2}
      onContinue={() => setOpen(false)}
    />
  );
}

describe("完成反馈", () => {
  it.each([
    {
      variant: "final",
      title: "所有迷雾已经消散",
      description: "最终契约已经达成。接下来将依次揭示通关线索与旅程出口。",
      action: "揭示最终线索",
      waves: 2,
      rays: 12,
    },
    {
      variant: "multi",
      title: "组合谜题全部破解",
      description: "你已完成本次组合中的 2 道谜题。",
      action: "查看组合结果",
      waves: 1,
      rays: 10,
    },
  ] as const)(
    "展示 $title 并通过主按钮继续",
    ({ variant, title, description, action, waves, rays }) => {
      const { baseElement } = render(<CompletionExample variant={variant} />);
      const dialog = screen.getByRole("dialog", { name: title });
      const button = within(dialog).getByRole("button", { name: action });
      expect(dialog).toHaveAccessibleDescription(description);
      expect(button).toHaveFocus();

      const stage = dialog.querySelector(".completion-stage");
      expect(stage).toHaveAttribute("aria-hidden", "true");
      expect(stage?.querySelectorAll(".celebration-wave")).toHaveLength(waves);
      expect(
        stage?.querySelectorAll(".celebration-ray:not(.celebration-ray--fine)"),
      ).toHaveLength(rays);
      if (variant === "final") {
        expect(
          stage?.querySelector(".completion-stage__star"),
        ).toBeInTheDocument();
        expect(stage?.querySelectorAll(".celebration-ray--fine")).toHaveLength(
          6,
        );
        expect(stage?.querySelectorAll(".celebration-spark")).toHaveLength(10);
      } else {
        expect(
          stage?.querySelector(".completion-count .tabular-nums"),
        ).toHaveTextContent(/^2$/);
        expect(
          stage?.querySelector(".completion-count .celebration-core-arc"),
        ).toBeInTheDocument();
      }

      fireEvent.keyDown(button, { key: "Escape" });
      const backdrop = baseElement.querySelector(".completion-backdrop")!;
      fireEvent.pointerDown(backdrop);
      fireEvent.click(backdrop);
      expect(dialog).toBeInTheDocument();
      expect(button).toHaveFocus();
      fireEvent.click(button);
      expect(
        screen.queryByRole("dialog", { name: title }),
      ).not.toBeInTheDocument();
    },
  );
});
