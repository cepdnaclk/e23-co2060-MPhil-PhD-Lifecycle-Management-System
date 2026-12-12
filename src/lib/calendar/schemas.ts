import { z } from "zod";
import { APP_USER_ROLES } from "@/types/auth";
import { audiences, categories, priorities, repeats, taskCategories, type Draft } from "./contract";
import { DAY, instant } from "./time";

export class CalendarError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

const text = (size: number) => z.string().trim().max(size).refine((value) => !/[\u0000\uD800-\uDFFF]/u.test(value));
const unique = (ids: string[]) => new Set(ids).size === ids.length;
const day = z.iso.date().refine((d) => d >= "1900-01-01" && d <= "2200-12-31");
const civil = z.iso.datetime({ local: true, precision: -1 }).refine((value) => value.length === 16 && day.safeParse(value.slice(0, 10)).success);
const zone = z.string().min(1).max(80).refine((name) => {
  try { new Intl.DateTimeFormat("en", { timeZone: name }); return !/^[+-]/.test(name); } catch { return false; }
});
const minutes = z.int().min(0).max(525600).nullable();
const draft = z.strictObject({
  title: text(120).refine(Boolean), description: text(2000), category: z.enum(categories), taskCategory: z.string().refine((v) => taskCategories.some((category) => category === v)).optional(), priority: z.enum(priorities),
  location: text(180), link: z.union([z.literal(""), z.url({ protocol: /^https$/ }).max(1024).refine((url) => {
    const target = new URL(url);
    return !target.username && !target.password;
  })]),
  audience: z.enum(audiences), targets: z.array(z.string().regex(/^[\w-]{1,128}$/)).max(50).refine(unique),
  groupId: z.uuid().nullable(), allDay: z.boolean(), cancelled: z.boolean(), zone,
  start: civil.nullable(), end: civil.nullable(), repeat: z.enum(repeats), until: day.nullable(), reminder: minutes,
  subtasks: z.array(z.strictObject({ id: z.uuid(), title: text(160).refine(Boolean) })).max(40)
    .refine((list) => unique(list.map((s) => s.id))),
});
const version = { id: z.uuid(), revision: z.int().positive() };
export const command = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("create"), requestId: z.uuid(), draft }),
  z.strictObject({ action: z.literal("update"), ...version, draft }),
  z.strictObject({ action: z.literal("delete"), ...version }),
  z.strictObject({ action: z.literal("progress"), ...version, day: z.union([day, z.literal("")]), done: z.boolean(),
    checked: z.array(z.uuid()).max(40).refine(unique) }),
  z.strictObject({ action: z.literal("watch"), key: z.union([
    z.string().regex(/^(progress|ethics|viva|correction|expected|target):[\w-]{1,128}$/),
    z.templateLiteral(["item:", z.uuid(), ":", z.union([z.literal("once"), z.iso.date()])]),
  ]), minutes }),
]);
export type Command = z.infer<typeof command>;
export const period = z.strictObject({ from: day, to: day, zone, published: z.enum(["yes","no"]).optional() })
  .refine(({ from, to }) => from <= to && Date.parse(to) - Date.parse(from) <= 92 * DAY);

export function prepare(input: Draft) {
  const { start, end, audience, targets, groupId, category, zone, allDay, until, repeat, ...rest } = input;
  const task = category === "Task";
  if ((audience === "GROUP") !== !!groupId ||
      ["PROGRAMME", "ROLES", "INVITED", "USERS"].includes(audience) !== !!targets.length ||
      (audience === "PROGRAMME" && !targets.every((id) => ["MPHIL", "PHD"].includes(id))) ||
      (audience === "ROLES" && !targets.every((id) => APP_USER_ROLES.some((r) => r === id)))) {
    throw new CalendarError("Choose a valid audience.");
  }
  if (task ? audience !== "PRIVATE" : rest.subtasks.length) throw new CalendarError("Tasks and subtasks must be private.");
  if (!start && (!task || end || repeat !== "NONE" || rest.reminder !== null)) {
    throw new CalendarError("Set a date before adding a repeat or reminder.");
  }
  if (until && (!start || repeat === "NONE" || until < start.slice(0, 10))) throw new CalendarError("Check the repeat end date.");
  const startsAt = start ? instant(start, zone) : null;
  const endsAt = end ? instant(end, zone) : null;
  if (start && (!startsAt || !endsAt || endsAt < startsAt || (!task && +endsAt === +startsAt) ||
      (allDay && (!start.endsWith("T00:00") || !end?.endsWith("T00:00") || +endsAt === +startsAt)) ||
      (task && !allDay && +startsAt !== +endsAt) || +endsAt - +startsAt > 32 * DAY)) {
    throw new CalendarError("Check start and end times, including daylight saving changes. Events can span up to 31 days.");
  }
  return { ...rest, taskCategory: task ? input.taskCategory ?? "General" : null, audience, targets, groupId, category, zone, allDay, until, repeat, startsAt: startsAt ?? null, endsAt: endsAt ?? null };
}
