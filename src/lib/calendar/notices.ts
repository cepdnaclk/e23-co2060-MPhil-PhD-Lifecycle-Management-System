import { createHash } from "node:crypto";
import type { CalendarItem, Prisma } from "@prisma/client";
import { eligible } from "./access";
import { wall } from "./time";

export async function writeNotices(db: Prisma.TransactionClient, recipients: string[], key: string, title: string, message: string, day: string) {
  let sent = 0;
  for (let i = 0; i < recipients.length; i += 500) {
    const result = await db.notification.createMany({
      data: recipients.slice(i, i + 500).map((recipientId) => ({
        id: "cal-" + createHash("sha256").update(JSON.stringify([key, recipientId])).digest("hex"),
        recipientId, title, message, event: "SYSTEM_NOTICE" as const, actionUrl: "/dashboard/calendar?date=" + day,
      })),
      skipDuplicates: true,
    });
    sent += result.count;
  }
  return sent;
}

export async function notifyAudience(db: Prisma.TransactionClient, item: CalendarItem, label: string, at: Date, actorId?: string) {
  const time = wall(at, item.zone);
  const keyOverride = "item:" + item.id + ":" + (item.repeat === "NONE" ? "once" : time.slice(0, 10));
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT viewer.id FROM users viewer JOIN calendar_items i ON i.id = ${item.id}
    WHERE ${eligible} AND (${!!actorId} OR NOT EXISTS (
      SELECT 1 FROM calendar_watches w WHERE w."userId" = viewer.id AND w."sourceKey" = ${keyOverride}
    ))`;
  const when = item.allDay ? time.slice(0, 10) : time.replace("T", " ") + " " + item.zone;
  const key = actorId ? `change:${item.id}:${item.revision}:${label}` : `reminder:${item.id}:${at.toISOString()}`;
  const recipients = rows.map((r) => r.id).filter((id) => id !== actorId);
  // No private content goes through the admin-visible SMTP outbox or delivery log.
  return writeNotices(db, recipients, key, label, item.title + " · " + when, time.slice(0, 10));
}
