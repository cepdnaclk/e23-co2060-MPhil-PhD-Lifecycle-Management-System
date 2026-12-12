import { Prisma, type CalendarItem } from "@prisma/client";
import { academicEntries } from "./academic";
import { editable, eligible, groupsFor } from "./access";
import type { CalendarPage, Draft, Entry, Period, Viewer } from "./contract";
import { CalendarError } from "./schemas";
import { addDays, DAY, instant, occurrences, wall } from "./time";

function asDraft(row: CalendarItem): Draft {
  const { title, description, category, priority, location, link, zone, allDay, repeat, until, reminder,
    cancelled, audience, targets, groupId, subtasks, startsAt, endsAt } = row;
  return {
    title, description, taskCategory: row.category === "Task" ? row.taskCategory ?? "General" : undefined, category: category as Draft["category"], priority: priority as Draft["priority"],
    location, link, zone, allDay, repeat, until, reminder, cancelled, audience, targets, groupId,
    subtasks: subtasks as Draft["subtasks"], start: startsAt && wall(startsAt, zone), end: endsAt && wall(endsAt, zone),
  };
}

function sourceOf(row: CalendarItem): Entry["source"] {
  switch (row.audience) {
    case "PRIVATE": return "Personal";
    case "INVITED": return "Shared";
    case "PROGRAMME": return "Programme";
    case "GROUP": return "Group";
    default: return "Faculty";
  }
}

export async function readCalendar(db: Prisma.TransactionClient, viewer: Viewer, period: Period & { published?: string }, now = new Date()): Promise<CalendarPage> {
  const { from, to, zone } = period;
  const published = period.published === "yes";
  if (published && viewer.role !== "ADMINISTRATOR") throw new CalendarError("Administrator access required.", 403);
  const start = instant(from + "T00:00", zone, true);
  const before = instant(addDays(to, 1) + "T00:00", zone, true);
  if (!start || !before) throw new CalendarError("Invalid calendar dates.");
  const groups = await groupsFor(db, viewer.userId);
  const entries = published ? [] : await academicEntries(db, viewer, { from: start, before }, zone, now);
  if (entries.length) {
    const watches = await db.calendarWatch.findMany({ where: { userId: viewer.userId, sourceKey: { in: entries.map((e) => e.id) } } });
    const choices = new Map(watches.map((w) => [w.sourceKey, w.minutes]));
    for (const entry of entries) entry.reminder = choices.get(entry.id) ?? null;
  }
  // A separate publisher list keeps non-recipient admin events off the personal calendar.
  const scope = published ? Prisma.sql`i."ownerId" = viewer.id AND i.audience IN ('ALL','ROLES','USERS','PROGRAMME')` : eligible;
  const ids = await db.$queryRaw<{ id: string }[]>`
    SELECT i.id FROM calendar_items i JOIN users viewer ON viewer.id = ${viewer.userId}
    WHERE (${scope}) AND (i."startsAt" IS NULL OR (
      i."startsAt" < ${new Date(+before + 2 * DAY)} AND (
        i."endsAt" >= ${new Date(+start - 2 * DAY)}
        OR (i.repeat <> 'NONE' AND (i.until IS NULL OR i.until >= ${addDays(from, -34)}))
      )
    ))`;
  const rows = await db.calendarItem.findMany({
    where: { id: { in: ids.map(({ id }) => id) } },
    include: { owner: { select: { displayName: true } }, progress: {
      where: { OR: [{ day: "" }, { day: { gte: addDays(from, -34), lte: addDays(to, 2) } }] },
    } },
  });
  const recipients = rows.filter((row) => editable(row, viewer, groups) && ["USERS", "INVITED"].includes(row.audience)).flatMap((row) => row.targets);
  const people = recipients.length ? await db.user.findMany({
    where: { id: { in: recipients } }, select: { id: true, role: true, displayName: true },
  }) : [];

  for (const row of rows) {
    const edit = editable(row, viewer, groups) ? asDraft(row) : undefined;
    const source = sourceOf(row);
    const attribution = row.groupId ? groups.find((g) => g.id === row.groupId)?.name ?? "Group"
      : source === "Personal" ? "Only me" : source === "Programme" ? row.targets.join(", ") : row.owner.displayName;
    const details = edit ? { edit, revision: row.revision, people: people.filter((p) => row.targets.includes(p.id)) } : {};
    const slots = row.startsAt ? occurrences(row, addDays(from, -34), addDays(to, 2)) : [{ day: "", start: null, end: null }];
    for (const slot of slots) {
      const displayZone = row.allDay ? row.zone : zone;
      const day = slot.start ? wall(slot.start, displayZone).slice(0, 10) : "";
      const lastDay = slot.end && slot.start && slot.end > slot.start
        ? wall(new Date(+slot.end - 1), displayZone).slice(0, 10) : day;
      if (day && (day > to || lastDay < from)) continue;
      const progress = row.progress.find((p) => p.day === (row.repeat === "NONE" ? "" : slot.day));
      const overdue = (row.category === "Task" || row.category === "Deadline") && slot.end && slot.end < now;
      entries.push({
        ...details, id: row.id, occurrence: slot.day, day, lastDay, start: slot.start?.toISOString() ?? null,
        end: slot.end?.toISOString() ?? null, title: row.title, taskCategory: row.category === "Task" ? row.taskCategory ?? "General" : undefined, category: row.category, source, attribution,
        location: row.location, link: row.link, description: row.description, priority: row.priority, allDay: row.allDay,
        status: row.cancelled ? "Cancelled" : progress?.done ? "Completed" : overdue ? "Overdue" : "Open",
        reminder: row.reminder, repeat: row.repeat, checked: progress?.checked,
      });
    }
  }
  const shared = entries.filter((entry) => !entry.edit && entry.source !== "Academic");
  if (shared.length) {
    const watches = await db.calendarWatch.findMany({ where: { userId: viewer.userId, sourceKey: { startsWith: "item:" } } });
    const overrides = new Map(watches.map((w) => [w.sourceKey, w.minutes]));
    for (const entry of shared) {
      entry.watchKey = "item:" + entry.id + ":" + (entry.repeat === "NONE" ? "once" : entry.occurrence);
      entry.override = overrides.get(entry.watchKey);
    }
  }
  entries.sort((a, b) => a.day.localeCompare(b.day) || Number(b.allDay) - Number(a.allDay)
    || (a.start ?? "").localeCompare(b.start ?? "") || a.title.localeCompare(b.title));
  return { entries, groups: groups.filter((group) => group.manage) };
}
