import { useState } from "react";
import { ArrowRightIcon, SparkleIcon, XIcon } from "@phosphor-icons/react";
import type { GameHomeLetter, HomeLetterAckResult } from "@/api/game.contracts";
import { Button } from "@/components/ui/Button";
import { AppDialog } from "@/components/ui/Dialog";
import { overlayPriority } from "@/components/ui/overlay-context";
import { RichContent } from "@/features/content/RichContent";
import { MediaPreviewContext } from "@/features/media/media-preview-context";
import {
  MediaViewer,
  type MediaViewerState,
} from "@/features/media/MediaViewer";
import { useDesktopLayout } from "@/shared/layout/useDesktopLayout";
import { HomeLetterHero } from "./HomeLetterHero";

interface HomeLetterModalProps {
  letter: GameHomeLetter;
  open: boolean;
  position: number;
  total: number;
  onAction: (action: HomeLetterAckResult["lastAction"]) => void;
  onExitComplete: () => void;
}

export function HomeLetterModal({
  letter,
  open,
  position,
  total,
  onAction,
  onExitComplete,
}: HomeLetterModalProps) {
  const desktop = useDesktopLayout();
  const [media, setMedia] = useState<MediaViewerState>(null);
  const welcome = letter.template === "welcome";
  const invitation = letter.template === "invitation";
  const announcement = letter.template === "announcement";
  const subtitleInHeader = !welcome && letter.subtitle;
  const dismiss = () => {
    if (letter.dismissible) onAction("dismiss");
  };
  const title = (
    <h2 className="home-letter__title" aria-hidden="true">
      {letter.title}
    </h2>
  );
  const badge = letter.badgeText && (
    <span className="home-letter__badge">
      {welcome && <SparkleIcon weight="fill" size={13} aria-hidden="true" />}
      {letter.badgeText}
    </span>
  );
  const details = (letter.badgeText || subtitleInHeader) && (
    <div className="home-letter__details">
      {badge}
      {invitation && letter.badgeText && subtitleInHeader && (
        <span aria-hidden="true">·</span>
      )}
      {subtitleInHeader && <span>{letter.subtitle}</span>}
    </div>
  );
  const counter = total > 1 && (
    <span className="home-letter__counter tabular-nums">
      <span className="sr-only">
        第 {position} 封，共 {total} 封
      </span>
      <span aria-hidden="true">
        {position} / {total}
      </span>
    </span>
  );

  return (
    <MediaPreviewContext.Provider value={setMedia}>
      <AppDialog
        overlayId="home-letter"
        priority={overlayPriority.homeLetter}
        open={open}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) dismiss();
        }}
        onExitComplete={onExitComplete}
        accessibleTitle={letter.title}
        overlayClassName="home-letter-overlay"
        contentClassName="home-letter"
        contentData={{
          "data-home-letter-template": letter.template,
          "data-home-letter-theme":
            letter.themeMode === "auto" ? undefined : letter.themeMode,
          "data-home-letter-layout": desktop ? "desktop" : undefined,
        }}
        closeOnEscape={letter.dismissible}
        closeOnOutside={letter.dismissible}
      >
        {letter.dismissible && (
          <Button
            variant="icon"
            className="home-letter__close"
            aria-label="关闭首页信"
            onClick={dismiss}
          >
            <XIcon size={19} aria-hidden="true" />
          </Button>
        )}
        <div
          className="home-letter__reading"
          tabIndex={0}
          role="region"
          aria-label="信件正文"
        >
          <HomeLetterHero letter={letter} onPreview={setMedia} />
          <header className="home-letter__header">
            {invitation && (
              <div className="home-letter__seal" aria-hidden="true">
                <SparkleIcon size={18} weight="fill" />
              </div>
            )}
            {announcement && (
              <span className="home-letter__rule" aria-hidden="true" />
            )}
            {invitation ? title : details}
            {invitation ? details : title}
          </header>
          {letter.content && (
            <RichContent
              className="home-letter__copy"
              source={letter.content}
            />
          )}
        </div>
        <footer className="home-letter__footer">
          {!welcome && counter}
          <Button
            variant="primary"
            className="home-letter__cta"
            onClick={() => onAction("cta")}
          >
            {letter.buttonText || "确认"}
            {!announcement && <ArrowRightIcon size={17} aria-hidden="true" />}
          </Button>
          {welcome && (counter || letter.subtitle) && (
            <div className="home-letter__footer-note">
              {counter}
              {letter.subtitle && <span>{letter.subtitle}</span>}
            </div>
          )}
        </footer>
      </AppDialog>
      <MediaViewer
        state={media}
        onClose={() => setMedia(null)}
        onImageIndexChange={(index) =>
          setMedia((current) =>
            current?.type === "images" ? { ...current, index } : current,
          )
        }
        onVideoPlayingChange={() => {}}
      />
    </MediaPreviewContext.Provider>
  );
}
