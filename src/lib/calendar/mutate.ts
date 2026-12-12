import type { CalendarItem, Prisma } from "@prisma/client";
import { appendLifecycleEvent } from "@/lib/audit/lifecycle";
import { academicEntries } from "./academic";
import { authorizeAudience, editable, groupsFor } from "./access";
import { official, type Draft, type Viewer } from "./contract";
import { notifyAudience } from "./notices";
import { CalendarError, prepare, type Command } from "./schemas";
import { sharedOccurrence } from "./shared";
import { nextFire, occurrences } from "./time";

async function announce(db: Prisma.TransactionClient, viewer: Viewer, row: CalendarItem, action: string, previous?: CalendarItem) {
  if (row.audience === "PRIVATE" || !row.startsAt) return;
  if (official(row.audience) || row.audience === "GROUP") {
    await appendLifecycleEvent(db, {
      eventKey: `calendar:${row.id}:${row.revision}:${action}`, eventType: "calendar." + action,
      actorUserId: viewer.userId, actorRole: viewer.role, aggregateType: "CalendarItem", aggregateId: row.id,
      previousState: previous?.startsAt?.toISOString(), newState: action === "deleted" ? null : row.startsAt.toISOString(),
      metadata: { audience: row.audience, revision: row.revision, cancelled: row.cancelled, targetCount: row.targets.length },
    });
  }
  const label = action === "deleted" || row.cancelled ? "Event cancelled"
    : action === "created" ? row.audience === "INVITED" ? "Calendar invitation" : "New calendar event"
    : previous?.startsAt?.getTime() !== row.startsAt.getTime() ? "Event rescheduled" : "Event updated";
  if (!row.cancelled || (action === "updated" && !previous?.cancelled)) {
    await notifyAudience(db, row, label, row.startsAt, viewer.userId);
  }
}

export async function mutateCalendar(db: Prisma.TransactionClient, viewer: Viewer, input: Command, now = new Date()) {
  const { userId } = viewer;
  if (input.action === "watch") {
    const sourceKey = input.key;
    if (input.minutes === null) {
      await db.calendarWatch.deleteMany({ where: { userId, sourceKey } });
    } else {
      let startsAt: Date | undefined;
      if (sourceKey.startsWith("item:")) startsAt = (await sharedOccurrence(db, userId, sourceKey))?.start;
      else {
        const [entry] = await academicEntries(db, viewer, { keys: [sourceKey] }, "UTC", now);
        if (entry?.start && ["Open", "Returned"].includes(entry.status)) startsAt = new Date(entry.start);
      }
      if (!startsAt) throw new CalendarError("This date is no longer available.", 404);
      const data = { minutes: input.minutes, startsAt };
      if (+data.startsAt - data.minutes * 60000 < +now) throw new CalendarError("Choose a reminder time in the future.");
      await db.calendarWatch.upsert({ where: { userId_sourceKey: { userId, sourceKey } }, create: { userId, sourceKey, ...data }, update: data });
    }
    return { id: sourceKey };
  }

  const groups = await groupsFor(db, userId);
  if (input.action === "create") {
    const data = prepare(input.draft);
    await authorizeAudience(db, viewer, groups, data);
    const { requestId } = input;
    const previous = await db.calendarItem.findUnique({ where: { ownerId_requestId: { ownerId: userId, requestId } } });
    if (previous) return { id: previous.id };
    const nextFireAt = nextFire(data, now);
    if (!data.cancelled && data.reminder !== null && !nextFireAt) throw new CalendarError("Choose a reminder time in the future.");
    const row = await db.calendarItem.create({ data: { ...data, requestId, ownerId: userId, nextFireAt } });
    await announce(db, viewer, row, "created");
    return { id: row.id };
  }

  const { id, revision } = input;
  const row = await db.calendarItem.findUnique({ where: { id } });
  if (!row || !editable(row, viewer, groups)) throw new CalendarError("Calendar item unavailable.", 404);
  if (row.revision !== revision) throw new CalendarError("This item changed. Reopen it to use the latest version.", 409);
  if (input.action === "delete") {
    await announce(db, viewer, row, "deleted", row);
    await db.calendarItem.delete({ where: { id, revision } });
  } else if (input.action === "progress") {
    const { day, checked, done } = input;
    const subtasks = row.subtasks as Draft["subtasks"];
    const recurring = row.repeat !== "NONE";
    if (row.cancelled || row.audience !== "PRIVATE" || row.category !== "Task" ||
        (recurring ? !day || !occurrences(row, day, day).next().value : day !== "") ||
        checked.some((key) => !subtasks.some((s) => s.id === key))) throw new CalendarError("Invalid task or occurrence.");
    await db.calendarProgress.upsert({
      where: { itemId_day: { itemId: id, day } }, create: { itemId: id, day, done, checked }, update: { done, checked },
    });
    await db.calendarItem.update({ where: { id, revision }, data: { revision: { increment: 1 } } });
  } else {
    const data = prepare(input.draft);
    if (row.audience !== data.audience || row.groupId !== data.groupId || (row.category === "Task") !== (data.category === "Task")) {
      throw new CalendarError("Create a new item to change its sharing scope or type.");
    }
    await authorizeAudience(db, viewer, groups, data);
    if (row.category === "Task" && row.repeat !== data.repeat && await db.calendarProgress.count({ where: { itemId: id } })) {
      throw new CalendarError("Create a new series to change repetition after recording progress.");
    }
    const nextFireAt = nextFire(data, now);
    if (!data.cancelled && data.reminder !== null && !nextFireAt && (row.reminder !== data.reminder ||
        row.startsAt?.getTime() !== data.startsAt?.getTime() || row.cancelled)) {
      throw new CalendarError("Choose a future reminder time or remove the reminder.");
    }
    const updated = await db.calendarItem.update({ where: { id, revision }, data: {
      ...data, nextFireAt, revision: { increment: 1 },
    } });
    await announce(db, viewer, updated, "updated", row);
  }
  return { id };
}
