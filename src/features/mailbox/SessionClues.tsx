import { StarFourIcon } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { gameApi, isFatalGameError } from "@/api/game.client";
import type {
  SessionClueArchiveDetail,
  SessionClueArchiveItem,
} from "@/api/game.contracts";
import { uiCopy } from "@/config/ui-copy";
import { MultiQuestClueDialog } from "@/features/clues/MultiQuestClueDialog";
import { combinationView } from "@/features/game/clue-presentation";
import { GameFailure } from "@/features/game/components/GameState";
import { formatGameDate } from "@/features/game/game-presentation";
import { useGame } from "@/features/game/useGame";
import { MailboxArchiveView } from "./MailboxArchiveView";
import { MailboxRow } from "./MailboxRow";
import {
  mailboxArchiveKey,
  uniqueArchiveItems,
  useMailboxArchive,
  visibleArchivePages,
} from "./mailbox-archive";

function sameClue(a: SessionClueArchiveItem, b: SessionClueArchiveItem) {
  return a.assignmentId === b.assignmentId && a.clueId === b.clueId;
}

export function SessionClues() {
  const archive = useMailboxArchive("session_clues");
  const client = useQueryClient();
  const { player } = useGame();
  const [detail, setDetail] = useState<SessionClueArchiveDetail | null>(null);
  const [opening, setOpening] = useState(false);
  const [failure, setFailure] = useState<{
    error: unknown;
    retryEntry?: SessionClueArchiveItem;
  } | null>(null);
  const inFlight = useRef<AbortController | null>(null);
  useEffect(() => () => inFlight.current?.abort(), []);

  const rows = uniqueArchiveItems(
    visibleArchivePages(archive).flatMap((page) =>
      page.category === "session_clues" ? page.items : [],
    ),
  );
  const visibleDetail =
    detail && rows.some((item) => sameClue(item, detail.item)) ? detail : null;
  if (detail && !visibleDetail) setDetail(null);

  async function open(entry: SessionClueArchiveItem) {
    inFlight.current?.abort();
    const operation = new AbortController();
    inFlight.current = operation;
    setOpening(true);
    setFailure(null);

    async function discardStaleEntry(message: string) {
      const queryKey = mailboxArchiveKey(player.id, "session_clues");
      await client.cancelQueries({ queryKey, exact: true });
      if (operation.signal.aborted) return;
      setFailure({ error: new Error(message) });
      void client.resetQueries({ queryKey, exact: true });
    }

    try {
      const current = await gameApi.mailboxSessionClue(
        entry.assignmentId,
        operation.signal,
      );
      if (operation.signal.aborted) return;
      if (sameClue(entry, current.item)) setDetail(current);
      else await discardStaleEntry(uiCopy.mailbox.clueChanged);
    } catch (error) {
      if (operation.signal.aborted) return;
      if (isFatalGameError(error))
        await discardStaleEntry(uiCopy.mailbox.clueUnavailable);
      else setFailure({ error, retryEntry: entry });
    } finally {
      if (inFlight.current === operation && !operation.signal.aborted) {
        inFlight.current = null;
        setOpening(false);
      }
    }
  }

  const retry = failure?.retryEntry;
  return (
    <MailboxArchiveView
      query={archive}
      loading={uiCopy.mailbox.cluesLoading}
      empty={uiCopy.mailbox.cluesEmpty}
      description={uiCopy.mailbox.cluesDescription}
      hasItems={rows.length > 0}
    >
      {opening && <p role="status">{uiCopy.mailbox.clueOpening}</p>}
      {failure && (
        <GameFailure
          error={failure.error}
          retry={
            retry && rows.some((row) => sameClue(row, retry))
              ? () => void open(retry)
              : undefined
          }
        />
      )}
      <div className="mailbox-list">
        {rows.map((row) => (
          <MailboxRow
            key={row.id}
            title={row.sessionTitle}
            summary=""
            meta={
              <>
                {row.title !== row.sessionTitle && <span>{row.title}</span>}
                <time dateTime={row.unlockedAt}>
                  {formatGameDate(row.unlockedAt)}
                </time>
              </>
            }
            icon={<StarFourIcon weight="regular" />}
            onOpen={() => void open(row)}
          />
        ))}
      </div>
      <MultiQuestClueDialog
        clue={visibleDetail ? combinationView(visibleDetail.clue) : null}
        open={Boolean(visibleDetail)}
        onClose={() => setDetail(null)}
        fallbackDescription=""
      />
    </MailboxArchiveView>
  );
}
