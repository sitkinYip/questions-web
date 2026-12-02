import type { ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { uiCopy } from "@/config/ui-copy";
import {
  GameEmptyState,
  GameFailure,
  GameLoading,
} from "@/features/game/components/GameState";
import type { useMailboxArchive } from "./mailbox-archive";

export function MailboxArchiveView({
  query,
  loading,
  empty,
  description,
  hasItems,
  children,
}: {
  query: ReturnType<typeof useMailboxArchive>;
  loading: string;
  empty: string;
  description: string;
  hasItems: boolean;
  children: ReactNode;
}) {
  if (query.isPending) return <GameLoading label={loading} />;
  return (
    <>
      {query.isError && (
        <GameFailure
          error={query.error}
          retry={() => {
            if (query.isFetchNextPageError && hasItems)
              void query.fetchNextPage({ cancelRefetch: false });
            else void query.refetch({ cancelRefetch: false });
          }}
        />
      )}
      {children}
      {!query.isError && !hasItems && !query.hasNextPage && (
        <GameEmptyState title={empty}>{description}</GameEmptyState>
      )}
      {query.hasNextPage && (!query.isError || hasItems) && (
        <div className="mailbox-pagination">
          <Button
            disabled={query.isFetching}
            onClick={() => void query.fetchNextPage({ cancelRefetch: false })}
          >
            {query.isFetchingNextPage
              ? uiCopy.mailbox.loadingMore
              : uiCopy.mailbox.loadMore}
          </Button>
        </div>
      )}
    </>
  );
}
