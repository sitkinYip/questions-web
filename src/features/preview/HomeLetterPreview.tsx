import { useState } from "react";
import type { GameHomeLetter } from "@/api/game.contracts";
import { Button } from "@/components/ui/Button";
import { HomeLetterModal } from "@/features/home-letter/HomeLetterModal";
import { useLetterLottie } from "@/features/home-letter/useLetterLottie";

interface Props {
  value: Omit<GameHomeLetter, "id">;
  queued: boolean;
  paused?: boolean;
}

export function HomeLetterPreview({ value, queued, paused }: Props) {
  const [feedback, setFeedback] = useState("");
  const [position, setPosition] = useState(1);
  const total = queued ? 3 : 1;
  const remaining = total - position;
  const letter = {
    ...value,
    id: "editor-home-letter",
    title: value.title.trim() || "未填写标题",
  };
  const { player } = useLetterLottie(paused || feedback ? undefined : letter);
  // Release the entire portal tree (including fullscreen media) when the
  // editor hides this frame. Returning always starts with muted media.
  if (paused) return null;
  const missing =
    value.template === "immersive" &&
    value.hideTitle &&
    !(value.heroType !== "none" && value.heroUrl) &&
    ![value.badgeText, value.subtitle, value.content].some((item) =>
      item.trim(),
    );
  return (
    <>
      <div className="preview-lobby" aria-hidden="true">
        <div className="preview-lobby__nav">赴星之约</div>
        <h1>启程</h1>
        <div className="preview-lobby__sessions">
          <div>星轨初遇</div>
          <div>冬夜观星</div>
          <div>回声航线</div>
        </div>
      </div>
      {feedback || missing ? (
        <div className="preview-home-feedback">
          <p role="status">
            {missing ? (
              "请添加主视觉、正文、角标或副说明，或显示页面标题。"
            ) : (
              <>
                {feedback}
                {queued && (
                  <span>
                    {remaining ? `队列剩余 ${remaining} 封` : "已完成三封连弹"}
                  </span>
                )}
              </>
            )}
          </p>
          {!missing && remaining > 0 && (
            <Button
              variant="primary"
              onClick={() => {
                setPosition(position + 1);
                setFeedback("");
              }}
            >
              继续体验下一封
            </Button>
          )}
          {!missing && (
            <Button
              variant={remaining ? "secondary" : "primary"}
              onClick={() => {
                setPosition(1);
                setFeedback("");
              }}
            >
              重新弹出预览
            </Button>
          )}
        </div>
      ) : (
        <HomeLetterModal
          letter={letter}
          player={player}
          open
          position={position}
          total={total}
          manageFocus={false}
          onAction={(action) =>
            setFeedback(
              action === "skip"
                ? "已模拟跳过动效，未发送回执"
                : action === "dismiss"
                  ? "已模拟关闭首页信"
                  : value.actionUrl
                    ? "已模拟跳转至 " + value.actionUrl
                    : "已模拟确认首页信",
            )
          }
          onExitComplete={() => {}}
        />
      )}
    </>
  );
}
