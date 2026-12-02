import { useInfiniteQuery } from "@tanstack/react-query";
import { gameApi, isFatalGameError } from "@/api/game.client";
import type { MailboxArchiveCategory } from "@/api/game.contracts";
import { useGame } from "@/features/game/useGame";

export const mailboxArchiveKey = (
  playerId: string,
  category: MailboxArchiveCategory,
) => ["game", playerId, "mailbox", category] as const;

export function useMailboxArchive(category: MailboxArchiveCategory) {
  const { player } = useGame();
  return useInfiniteQuery({
    queryKey: mailboxArchiveKey(player.id, category),
    queryFn: async ({ pageParam, signal }) => {
      // An observer can be released before the request starts, including on a Strict Mode remount.
      await Promise.resolve();
      return gameApi.mailboxArchive(category, pageParam, signal);
    },
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    gcTime: 0,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
}

export function visibleArchivePages(
  query: ReturnType<typeof useMailboxArchive>,
) {
  return query.isError && isFatalGameError(query.error)
    ? []
    : (query.data?.pages ?? []);
}

export function uniqueArchiveItems<T extends { id: string }>(items: T[]) {
  const unique = new Map<string, T>();
  for (const item of items) {
    if (!unique.has(item.id)) unique.set(item.id, item);
  }
  return [...unique.values()];
}
