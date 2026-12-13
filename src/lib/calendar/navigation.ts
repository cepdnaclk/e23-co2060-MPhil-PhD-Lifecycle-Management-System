import { z } from "zod";

const calendarPath = "/dashboard/calendar";
const dateSchema = z.iso.date().refine((day) => day >= "1901-01-01" && day < "2200-01-01");

export function calendarDate(value: unknown) {
  return dateSchema.safeParse(value).data;
}

export function calendarHref(day: unknown) {
  const date = calendarDate(day);
  return date ? calendarPath + "?date=" + date : calendarPath;
}

export function isCalendarReturnPath(path: string | null): path is string {
  if (path === calendarPath) return true;
  const prefix = calendarPath + "?date=";
  return !!path && path.startsWith(prefix) && calendarDate(path.slice(prefix.length)) !== undefined;
}
