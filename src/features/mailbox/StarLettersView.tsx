import { SparkleIcon } from "@phosphor-icons/react";
import {
  legacyPreviewPlainText,
  parseLegacyPreview,
} from "@/domain/content/parser";
import { RichTextPreview } from "@/features/content/RichTextPreview";
import { formatGameDate } from "@/features/game/game-presentation";
import type { StarLetterArchiveItem } from "@/api/game.contracts";
import { MailboxRow } from "./MailboxRow";

export function StarLettersView({
  letters,
  onOpen,
}: {
  letters: readonly StarLetterArchiveItem[];
  onOpen: (letter: StarLetterArchiveItem) => void;
}) {
  return (
    <div className="mailbox-list">
      {letters.map((letter) => {
        const finale = letter.origin === "finale";
        const title = finale ? letter.sessionTitle : letter.title;
        const source = finale ? letter.title : letter.sessionTitle;
        const summarySpans = parseLegacyPreview(letter.description, {
          preserveLineBreaks: true,
        });
        const summaryText = legacyPreviewPlainText(summarySpans).trim();
        const showSummary =
          summaryText.length > 0 &&
          summaryText !== title.trim() &&
          summaryText !== source.trim();
        return (
          <MailboxRow
            key={letter.id}
            title={title}
            summary={
              showSummary ? <RichTextPreview spans={summarySpans} /> : null
            }
            meta={
              <>
                {source && source !== title && <span>{source}</span>}
                <time dateTime={letter.sentAt}>
                  {formatGameDate(letter.sentAt)}
                </time>
              </>
            }
            icon={<SparkleIcon weight="regular" />}
            onOpen={() => onOpen(letter)}
          />
        );
      })}
    </div>
  );
}
