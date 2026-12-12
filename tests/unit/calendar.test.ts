import { describe, expect, it } from "vitest";
import { instant, nextFire, occurrences, wall } from "@/lib/calendar/time";

const zone = "America/New_York";
const schedule = {
  zone, repeat: "DAILY", until: "2026-03-09", allDay: false,
  startsAt: new Date("2026-03-07T14:00Z"), endsAt: new Date("2026-03-07T15:00Z"),
  cancelled: false, reminder: 15,
} as const;

describe("planner civil time", () => {
  it("rejects gaps, resolves folds consistently and handles partial hours", () => {
    expect(instant("2026-03-08T02:30", zone)).toBeUndefined();
    expect(instant("2026-11-01T01:30", zone)?.toISOString()).toBe("2026-11-01T05:30:00.000Z");
    expect(wall(new Date("2026-12-31T19:00Z"), "Asia/Colombo")).toBe("2027-01-01T00:30");
  });
  it("keeps wall time through DST, includes the last day and stops reminders", () => {
    const batch = [...occurrences(schedule, "2026-03-06", "2026-03-11")];
    expect(batch.map(({ start }) => start.getUTCHours())).toEqual([14, 13, 13]);
    expect(nextFire(schedule, schedule.startsAt)).toEqual(new Date("2026-03-08T12:45Z"));
    expect(nextFire(schedule, new Date("2026-03-09T13:00Z"))).toBeNull();
    expect(nextFire({ ...schedule, cancelled: true }, schedule.startsAt)).toBeNull();
  });
  it("skips nonexistent month days without drifting", () => {
    const series = { ...schedule, repeat: "MONTHLY", until: null,
      startsAt: new Date("2026-01-31T15:00Z"), endsAt: new Date("2026-01-31T16:00Z") } as const;
    expect([...occurrences(series, "2026-01-01", "2026-04-30")].map((o) => o.day)).toEqual(["2026-01-31", "2026-03-31"]);
  });
  it("keeps all-day boundaries local on a 23-hour day", () => {
    const series = { ...schedule, allDay: true, startsAt: new Date("2026-03-07T05:00Z"), endsAt: new Date("2026-03-08T05:00Z") };
    const [o] = [...occurrences(series, "2026-03-08", "2026-03-08")];
    expect(+o.end - +o.start).toBe(23 * 3600000);
  });
});
