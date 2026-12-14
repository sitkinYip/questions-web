import { useState } from "react";
import { uiCopy } from "@/config/ui-copy";
import { EnvelopeSimpleIcon, EnvelopeOpenIcon } from "@phosphor-icons/react";
import type { GameNotification } from "@/api/game.contracts";
import { GameFailure } from "@/features/game/components/GameState";
import { useGameReadNotifications } from "@/features/game/hooks/useGameReadNotifications";
import { formatGameDate } from "@/features/game/game-presentation";
import { MailboxRow } from "@/features/mailbox/MailboxRow";
import { NotificationDialog } from "@/features/notification/NotificationDialog";
import {
  MediaViewer,
  type MediaViewerState,
} from "@/features/media/MediaViewer";
import { parseLegacyPreview } from "@/domain/content/parser";
import { RichTextPreview } from "@/features/content/RichTextPreview";

export function NotificationLetter({
  note,
  selected = false,
  onSelect,
}: {
  note: GameNotification;
  selected?: boolean;
  onSelect?: () => void;
}) {
  const mutation = useGameReadNotifications();
  return (
    <NotificationLetterView
      note={note}
      selected={selected}
      onSelect={onSelect}
      pending={mutation.isPending}
      error={mutation.isError ? mutation.error : undefined}
      onRead={() => mutation.mutateAsync({ ids: [note.id] })}
    />
  );
}

export function NotificationLetterView({
  note,
  selected = false,
  onSelect,
  pending = false,
  error,
  onRead,
  defaultOpen = false,
}: {
  note: GameNotification;
  selected?: boolean;
  onSelect?: () => void;
  pending?: boolean;
  error?: unknown;
  onRead: () => void | Promise<unknown>;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [media, setMedia] = useState<MediaViewerState>(null);
  const summarySpans = parseLegacyPreview(note.content, {
    preserveLineBreaks: false,
    maxLength: 160,
  });
  async function accept() {
    if (pending) return;
    try {
      await onRead();
      setOpen(false);
    } catch {
      /* The mutation exposes an actionable error below. */
    }
  }
  return (
    <>
      <MailboxRow
        title={
          note.title || note.popupTitle || uiCopy.notificationLetter.newLetter
        }
        summary={
          summarySpans.length > 0 ? (
            <RichTextPreview spans={summarySpans} />
          ) : (
            uiCopy.mailbox.media
          )
        }
        meta={
          <>
            <span>
              {note.readAt
                ? uiCopy.notificationLetter.read
                : uiCopy.notificationLetter.newLetter}
            </span>
            <time dateTime={note.sentAt}>{formatGameDate(note.sentAt)}</time>
          </>
        }
        icon={note.readAt ? <EnvelopeOpenIcon /> : <EnvelopeSimpleIcon />}
        unread={!note.readAt}
        selected={selected}
        pending={pending}
        onOpen={() => {
          if (onSelect) onSelect();
          else setOpen(true);
        }}
        onRead={() => void accept()}
      />
      {!!error && !open && (
        <GameFailure error={error} retry={() => void accept()} />
      )}
      {!onSelect && (
        <>
          <NotificationDialog
            notification={
              open
                ? {
                    ...note,
                    buttonText: note.readAt
                      ? uiCopy.mailbox.close
                      : note.buttonText || uiCopy.notificationLetter.accept,
                    createdAt: note.sentAt,
                    revision: note.sentAt,
                  }
                : null
            }
            userId=""
            queuedCount={1}
            onClose={() => setOpen(false)}
            onAcknowledge={
              note.readAt ? () => setOpen(false) : () => void accept()
            }
            pending={pending}
            feedback={
              error ? (
                <GameFailure error={error} retry={() => void accept()} />
              ) : undefined
            }
            onOpenImages={(urls) =>
              setMedia({ type: "images", urls, index: 0 })
            }
            onOpenVideo={(url, poster) =>
              setMedia({ type: "video", url, poster })
            }
          />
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
        </>
      )}
    </>
  );
}
