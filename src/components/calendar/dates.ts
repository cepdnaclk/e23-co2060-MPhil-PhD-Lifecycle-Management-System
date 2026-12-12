import type { Entry } from "@/lib/calendar/contract";
import { DAY, addDays, wall } from "@/lib/calendar/time";

export const views = ["Month", "Week", "Day", "Agenda", "Upcoming", "Tasks"] as const;
export type View = typeof views[number] | "Published";
export const label = (day: string, options: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) =>
  new Date(day).toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });
export const shortDay = (day: string) => label(day, { day: "numeric", month: "short" });
export const clock = (value: string, zone: string) => wall(new Date(value), zone).slice(11);
export const timeLabel = (e: Entry, zone: string) => !e.start ? "Unscheduled" : e.allDay ? "All day" :
  clock(e.start, zone) + (e.end && e.start !== e.end ? " – " + clock(e.end, zone) : "");
export const monday = (day: string) => addDays(day, -(new Date(day).getUTCDay() + 6) % 7);
export const sameDay = (item: Entry, day: string) => item.day <= day && item.lastDay >= day;
export const keyOf = (item: Entry) => item.id + "/" + item.occurrence;
export const finished = (e: Entry) => ["Completed", "Cancelled", "Waived", "Submitted"].includes(e.status);
export const canMove = (e: Entry) => !!e.edit && e.edit.audience === "PRIVATE" && e.repeat === "NONE" && !finished(e);

export function shiftMonth(day: string, count: number) {
  const d = new Date(day);
  const n = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + count + 1, 0);
  d.setUTCDate(Math.min(n, d.getUTCDate()));
  return d.toISOString().slice(0, 10);
}

export function windowFor(view: View, day: string) {
  const first = day.slice(0, 7) + "-01";
  const from = view === "Month" ? monday(first) : view === "Week" ? monday(day) : view === "Tasks" ? addDays(day, -30) : day;
  const last = addDays(shiftMonth(first, 1), -1);
  const to = view === "Month" ? addDays(monday(last), 6)
    : addDays(from, view === "Day" ? 0 : view === "Week" ? 6 : view === "Tasks" ? 89 : 29);
  return { from, to, days: Array.from({ length: 1 + (Date.parse(to) - Date.parse(from)) / DAY }, (_, i) => addDays(from, i)) };
}

export function moveDraft(entry: Entry, to: string) {
  if (!entry.edit || !canMove(entry)) return;
  const { start, end } = entry.edit;
  if (!start || !end) return { ...entry.edit, allDay: true, start: to + "T00:00", end: addDays(to, 1) + "T00:00" };
  const delta = (Date.parse(to) - Date.parse(entry.day)) / DAY;
  const move = (value: string) => addDays(value.slice(0, 10), delta) + value.slice(10);
  return { ...entry.edit, start: move(start), end: move(end) };
}
