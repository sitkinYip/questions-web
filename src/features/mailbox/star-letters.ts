import type {
  GameAssignment,
  StarLetterArchiveItem,
} from "@/api/game.contracts";
import { uiCopy } from "@/config/ui-copy";

/** Projects a simulated assignment for the standalone editor preview. */
export function selectStarLetters(
  assignments: readonly GameAssignment[],
): StarLetterArchiveItem[] {
  const entries = new Map<string, StarLetterArchiveItem>();
  for (const assignment of assignments) {
    if (assignment.status === "cancelled") continue;
    const add = (
      narrative: string,
      title: string,
      description: string,
      sentAt: string,
      origin: StarLetterArchiveItem["origin"],
    ) => {
      const id = `${assignment.id}:${narrative}`;
      if (!narrative || entries.has(id)) return;
      entries.set(id, {
        id,
        assignmentId: assignment.id,
        contentId: narrative,
        title,
        description,
        sessionTitle: assignment.title,
        sentAt,
        origin,
      });
    };
    for (const clue of assignment.clues) {
      if (clue.kind !== "letter" && clue.kind !== "bless") continue;
      add(
        clue.narrative,
        clue.content.title || uiCopy.mailbox.stars,
        clue.content.description || clue.content.text,
        clue.unlockedAt,
        "grant",
      );
    }
    if (
      assignment.status === "completed" &&
      assignment.completionTarget?.kind === "narrative"
    ) {
      add(
        assignment.completionTarget.id,
        uiCopy.mailbox.finale,
        assignment.title,
        assignment.completedAt,
        "finale",
      );
    }
  }
  return [...entries.values()].sort(
    (a, b) => b.sentAt.localeCompare(a.sentAt) || a.id.localeCompare(b.id),
  );
}
