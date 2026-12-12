import type { CalendarRepeat } from "@prisma/client";

export const DAY = 86_400_000;
const formats = new Map<string, Intl.DateTimeFormat>();

// ISO civil time, independent of the browser or server's own time zone.
export function wall(date: Date, zone: string) {
  let format = formats.get(zone);
  if (!format) {
    format = new Intl.DateTimeFormat("sv-SE", {
      timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    });
    if (formats.size >= 64) formats.clear();
    formats.set(zone, format);
  }
  return format.format(date).replace(" ", "T");
}

export function instant(local: string, zone: string, shiftGap = false) {
  const naive = Date.parse(local + ":00Z");
  // Probe both sides of a transition. Choose the earlier occurrence in a fold.
  const offsets = new Set([-DAY, DAY].map((delta) =>
    Date.parse(wall(new Date(naive + delta), zone) + ":00Z") - (naive + delta)));
  const candidates = [...offsets].map((offset) => new Date(naive - offset)).sort((a, b) => +a - +b);
  return candidates.find((date) => wall(date, zone) === local)
    ?? (shiftGap ? candidates.find((date) => wall(date, zone) > local) : undefined);
}

export function addDays(day: string, count: number) {
  return new Date(Date.parse(day) + count * DAY).toISOString().slice(0, 10);
}

export type Schedule = {
  startsAt: Date | null; endsAt: Date | null; zone: string; allDay: boolean;
  repeat: CalendarRepeat; until: string | null;
};

function matches(day: string, start: string, repeat: CalendarRepeat) {
  switch (repeat) {
    case "NONE": return day === start;
    case "DAILY": return true;
    case "WEEKLY": return (Date.parse(day) - Date.parse(start)) % (7 * DAY) === 0;
    case "MONTHLY": return day.slice(8) === start.slice(8);
    case "YEARLY": return day.slice(5) === start.slice(5);
  }
}

// Only scan the requested civil days, even for a series that began years ago.
export function* occurrences(item: Schedule, from: string, through: string) {
  const { startsAt, endsAt, zone, repeat, until } = item;
  if (!startsAt || !endsAt) return;
  const local = wall(startsAt, zone);
  const first = local.slice(0, 10);
  const last = repeat === "NONE" ? first : until && until < through ? until : through;
  const duration = +endsAt - +startsAt;
  const days = item.allDay ? (Date.parse(wall(endsAt, zone).slice(0, 10)) - Date.parse(first)) / DAY : 0;
  for (let day = from < first ? first : from; day <= last && day <= through; day = addDays(day, 1)) {
    if (!matches(day, first, repeat)) continue;
    const start = day === first ? startsAt : instant(day + local.slice(10), zone, true);
    if (!start || wall(start, zone).slice(0, 10) !== day) continue;
    const end = item.allDay ? instant(addDays(day, days) + "T00:00", zone, true) : new Date(+start + duration);
    if (end) yield { day, start, end };
  }
}

export function nextFire(item: Schedule & { reminder: number | null; cancelled: boolean }, now: Date) {
  if (item.cancelled || item.reminder === null || !item.startsAt) return null;
  const offset = item.reminder * 60_000;
  const from = wall(new Date(+now + offset), item.zone).slice(0, 10);
  const first = wall(item.startsAt, item.zone).slice(0, 10);
  // A leap-day series can skip a non-leap century.
  const through = addDays(first > from ? first : from, item.repeat === "YEARLY" ? 2922 : 64);
  for (const { start } of occurrences(item, from, through)) {
    if (+start - offset >= +now) return new Date(+start - offset);
  }
  return null;
}
