import type { DateDisplayPolicy } from "@/api/game.contracts";
import { formatGameDate } from "@/features/game/game-presentation";

export function archiveDate(instant: string, policy?: DateDisplayPolicy) {
  if (policy?.mode === "hidden") return null;
  if (policy?.mode === "custom") {
    // A calendar day has no offset. Never turn it into a device-local instant.
    const [year, month, day] = policy.date.split("-");
    return (
      <time dateTime={policy.date}>
        {year}年{Number(month)}月{Number(day)}日
      </time>
    );
  }
  return <time dateTime={instant}>{formatGameDate(instant)}</time>;
}

export function archiveMeta(
  source: string,
  instant: string,
  policy?: DateDisplayPolicy,
) {
  const time = archiveDate(instant, policy);
  if (!source) return time;
  return (
    <>
      <span>{source}</span>
      {time}
    </>
  );
}
