import type { Prisma } from "@prisma/client";
import { eligible } from "./access";
import { occurrences, wall } from "./time";

// A private, per-recipient override. Single events follow reschedules by ID.
// A repeating occurrence keeps its identity by civil start date within the series.
export async function sharedOccurrence(db: Prisma.TransactionClient, userId: string, key: string) {
  const [, id, day] = key.split(":");
  const [record] = await db.$queryRaw<{ id: string }[]>`
    SELECT i.id FROM calendar_items i JOIN users viewer ON viewer.id = ${userId}
    WHERE i.id = ${id} AND i.audience <> 'PRIVATE' AND NOT i.cancelled AND ${eligible}`;
  if (!record) return;
  const item = await db.calendarItem.findUnique({ where: { id } });
  if (!item?.startsAt || (day === "once") !== (item.repeat === "NONE")) return;
  const start = day === "once" ? item.startsAt : occurrences(item, day, day).next().value?.start;
  if (!start) return;
  const local = wall(start, item.zone);
  return { start, id, day: local.slice(0, 10), message: item.title + " · " +
    (item.allDay ? local.slice(0, 10) : local.replace("T", " ") + " " + item.zone) };
}
