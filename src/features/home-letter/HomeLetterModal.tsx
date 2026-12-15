import { useRef, useState, type ReactNode } from "react";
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
import { isPureLottie, showHomeLetterAction } from "./presentation";
import type { LetterPlayer } from "./useLetterLottie";

interface HomeLetterModalProps {
  letter: GameHomeLetter;
  player: LetterPlayer;
  open: boolean;
  position: number;
  total: number;
  manageFocus?: boolean;
  onAction: (action: HomeLetterAckResult["lastAction"] | "skip") => void;
  onExitComplete: () => void;
}

export function HomeLetterModal({
  letter,
  player,
  open,
  position,
  total,
  manageFocus = true,
  onAction,
  onExitComplete,
}: HomeLetterModalProps) {
  const desktop = useDesktopLayout();
  const [media, setMedia] = useState<MediaViewerState>(null);
  const [loadedPoster, setLoadedPoster] = useState("");
  const hasPoster = Boolean(
    letter.heroPosterUrl && letter.heroPosterUrl === loadedPoster,
  );
  const welcome = letter.template === "welcome";
  const invitation = letter.template === "invitation";
  const announcement = letter.template === "announcement";
  const immersive = letter.template === "immersive";
  const pure = isPureLottie(letter);
  const canSkip =
    !letter.dismissible &&
    (player.status === "loading" ||
      (pure && player.status === "failed" && !hasPoster));
  const showAction = showHomeLetterAction(letter);
  const appearance = {
    "data-home-letter-template": letter.template,
    "data-home-letter-theme":
      letter.themeMode === "auto" ? undefined : letter.themeMode,
  };
  const subtitleInHeader = !welcome && letter.subtitle;
  const dismiss = () => {
    if (letter.dismissible) onAction("dismiss");
  };
  const title = !(immersive && letter.hideTitle) && (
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
  const text = (
    <>
      {(title || details) && (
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
      )}
      {letter.content && (
        <RichContent className="home-letter__copy" source={letter.content} />
      )}
    </>
  );
  const body = (
    <>
      {(letter.dismissible || canSkip) && (
        <Button
          variant="icon"
          className="home-letter__close"
          aria-label={
            canSkip && player.status === "loading"
              ? "跳过等待，关闭首页信"
              : "关闭首页信"
          }
          onClick={canSkip ? () => onAction("skip") : dismiss}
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
        <HomeLetterHero
          letter={letter}
          player={player}
          onPreview={setMedia}
          hasPoster={hasPoster}
          onPosterChange={setLoadedPoster}
        />
        {immersive
          ? (title || details || letter.content) &&
            !pure && <div className="home-letter__message">{text}</div>
          : text}
      </div>
      {showAction && (
        <footer className="home-letter__footer">
          <Button
            variant="primary"
            className="home-letter__cta"
            onClick={() => onAction("cta")}
          >
            {letter.buttonText.trim() || "确认"}
            {!announcement && <ArrowRightIcon size={17} aria-hidden="true" />}
          </Button>
          {welcome && letter.subtitle.trim() && (
            <div className="home-letter__footer-note">{letter.subtitle}</div>
          )}
        </footer>
      )}
    </>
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
        accessibleDescription={
          total > 1 ? `第 ${position} 封，共 ${total} 封` : undefined
        }
        manageFocus={manageFocus}
        overlayClassName="home-letter-overlay"
        overlayData={appearance}
        contentClassName="home-letter"
        contentData={{
          ...appearance,
          "data-pure-lottie": pure ? "true" : undefined,
          "data-home-letter-layout": desktop ? "desktop" : undefined,
        }}
        closeOnEscape={letter.dismissible}
        closeOnOutside={letter.dismissible}
      >
        {immersive ? (
          <ImmersiveStage onDismiss={letter.dismissible ? dismiss : undefined}>
            {body}
          </ImmersiveStage>
        ) : (
          body
        )}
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

// A click that bubbled from media, text or a control is never a backdrop tap.
function ImmersiveStage({
  children,
  onDismiss,
}: {
  children: ReactNode;
  onDismiss?: () => void;
}) {
  const pointer = useRef<{ x: number; y: number; target: EventTarget } | null>(
    null,
  );
  const cancel = () => {
    pointer.current = null;
  };
  return (
    <div
      className="home-letter__stage"
      onPointerDownCapture={(event) => {
        pointer.current =
          event.button === 0 && event.isPrimary !== false
            ? { x: event.clientX, y: event.clientY, target: event.target }
            : null;
      }}
      onPointerMoveCapture={(event) => {
        const start = pointer.current;
        if (
          start &&
          Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6
        )
          cancel();
      }}
      onPointerCancelCapture={cancel}
      onScrollCapture={cancel}
      onClick={(event) => {
        const start = pointer.current;
        cancel();
        if (
          !onDismiss ||
          event.defaultPrevented ||
          event.button !== 0 ||
          (event.detail !== 0 &&
            (!start ||
              start.target !== event.target ||
              Math.hypot(event.clientX - start.x, event.clientY - start.y) >
                6)) ||
          window.getSelection()?.isCollapsed === false
        )
          return;
        if (
          event.target instanceof Element &&
          event.target.matches(
            ".home-letter__stage, .home-letter__reading, .home-letter__message, .home-letter__header, .home-letter__copy, .home-letter__footer",
          )
        )
          onDismiss();
      }}
    >
      {children}
    </div>
  );
}
