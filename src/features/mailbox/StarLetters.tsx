import { useNavigate } from "react-router-dom";
import { uiCopy } from "@/config/ui-copy";
import { MailboxArchiveView } from "./MailboxArchiveView";
import {
  uniqueArchiveItems,
  useMailboxArchive,
  visibleArchivePages,
} from "./mailbox-archive";
import { StarLettersView } from "./StarLettersView";

export function StarLetters() {
  const query = useMailboxArchive("star_letters");
  const navigate = useNavigate();
  const letters = uniqueArchiveItems(
    visibleArchivePages(query).flatMap((page) =>
      page.category === "star_letters" ? page.items : [],
    ),
  );
  return (
    <MailboxArchiveView
      query={query}
      loading={uiCopy.mailbox.starsLoading}
      empty={uiCopy.mailbox.starsEmpty}
      description={uiCopy.mailbox.starsDescription}
      hasItems={letters.length > 0}
    >
      <StarLettersView
        letters={letters}
        onOpen={({ assignmentId, contentId }) =>
          navigate(
            `/play/${encodeURIComponent(assignmentId)}/content/${encodeURIComponent(contentId)}`,
            { state: { fromMailbox: true } },
          )
        }
      />
    </MailboxArchiveView>
  );
}
