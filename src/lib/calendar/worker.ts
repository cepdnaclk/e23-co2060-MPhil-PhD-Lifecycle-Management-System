import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma/client";
import { withSerializableRetry } from "@/lib/prisma/transactions";
import { academicEntries } from "./academic";
import { notifyAudience, writeNotices } from "./notices";
import { sharedOccurrence } from "./shared";
import { DAY, nextFire, wall } from "./time";

export async function deliverSeries(db: Prisma.TransactionClient, id: string, now: Date) {
  const item = await db.calendarItem.findUnique({ where: { id } });
  if (!item?.nextFireAt || item.nextFireAt > now || item.reminder === null) return 0;
  const start = new Date(+item.nextFireAt + item.reminder * 60000);
  const day = item.repeat === "NONE" ? "" : wall(start, item.zone).slice(0, 10);
  const progress = await db.calendarProgress.findUnique({ where: { itemId_day: { itemId: id, day } } });
  const sent = item.cancelled || progress?.done || +item.nextFireAt < +now - DAY ? 0
    : await notifyAudience(db, item, "Calendar reminder", start);
  await db.calendarItem.update({ where: { id }, data: { nextFireAt: nextFire(item, new Date(+now + 1)) } });
  return sent;
}

// Resolve watches again at dispatch, so a moved or inaccessible deadline cannot
// leave a stale job. Only the reminder preference and last observed instant persist.
export async function deliverWatches(db: Prisma.TransactionClient, userId: string, now: Date) {
  const user = await db.user.findFirst({ where: { id: userId, isActive: true, firebaseUid: { not: null } }, select: { role: true } });
  const watches = await db.calendarWatch.findMany({ where: { userId } });
  if (!watches.length) return 0;
  const keys = watches.map((w) => w.sourceKey).filter((key) => !key.startsWith("item:"));
  const events = user && keys.length ? await academicEntries(db, { userId, role: user.role }, { keys }, "UTC", now) : [];
  let sent = 0;
  for (const watch of watches) {
    const { sourceKey, minutes } = watch;
    const event = events.find((entry) => entry.id === sourceKey);
    const where = { userId_sourceKey: { userId, sourceKey } };
    if (sourceKey.startsWith("item:")) {
      const occurrence = await sharedOccurrence(db, userId, sourceKey);
      if (!occurrence || +occurrence.start < +now - DAY) {
        await db.calendarWatch.delete({ where });
        continue;
      }
      const { id, start, day, message } = occurrence;
      if (+start !== +watch.startsAt) await db.calendarWatch.update({ where, data: { startsAt: start } });
      const due = +start - minutes * 60000;
      if (due <= +now && due >= +now - DAY) {
        sent += await writeNotices(db, [userId], "reminder:" + id + ":" + start.toISOString(), "Calendar reminder", message, day);
      }
      continue;
    }
    if (!event?.start || !["Open", "Returned", "Overdue"].includes(event.status) || Date.parse(event.start) < +now - DAY) {
      await db.calendarWatch.delete({ where });
      continue;
    }
    const startsAt = new Date(event.start);
    const due = +startsAt - minutes * 60_000;
    const changed = +watch.startsAt !== +startsAt;
    const ready = due <= +now && due >= +now - DAY;
    // The viva workflow already issues its own scheduling notices.
    const moved = changed && (!sourceKey.startsWith("viva:") || (user?.role !== "STUDENT" && user?.role !== "EXAMINER"));
    if (moved || ready) {
      const message = [event.title, event.attribution, event.start.slice(0, 16).replace("T", " ") + " UTC"].join(" · ");
      const key = `academic:${sourceKey}:${event.start}:${ready ? "due" : "moved"}`;
      sent += await writeNotices(db, [userId], key, moved ? "Academic date changed" : "Academic reminder", message, event.day);
    }
    if (changed) await db.calendarWatch.update({ where, data: { startsAt } });
  }
  return sent;
}

export async function runCalendarTick(now = new Date()) {
  let sent = 0;
  let scanned = 0;
  // Short serializable transactions and deterministic Notification IDs make overlapping ticks safe.
  const due = await prisma.calendarItem.findMany({
    where: { nextFireAt: { lte: now } }, select: { id: true }, orderBy: { nextFireAt: "asc" }, take: 500,
  });
  for (const { id } of due) sent += await withSerializableRetry((db) => deliverSeries(db, id, now));
  let cursor = "";
  for (;;) {
    const page = await prisma.calendarWatch.groupBy({
      by: ["userId"], where: { userId: { gt: cursor } }, orderBy: { userId: "asc" }, take: 100,
    });
    if (!page.length) break;
    for (const { userId } of page) {
      sent += await withSerializableRetry((db) => deliverWatches(db, userId, now));
      cursor = userId;
      scanned++;
    }
  }
  return { sent, series: due.length, watchers: scanned, more: due.length === 500 };
}
