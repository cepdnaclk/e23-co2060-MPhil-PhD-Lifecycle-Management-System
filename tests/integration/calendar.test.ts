import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { deliverSeries, deliverWatches } from "@/lib/calendar/worker";
import { withSerializableRetry } from "@/lib/prisma/transactions";
import { GET, POST } from "@/app/api/calendar/route";
import { verifyFirebaseToken, type VerifiedFirebaseToken } from "@/lib/firebase/admin";
import { prisma } from "@/lib/prisma/client";
import { APP_USER_ROLES, type AppUserRole } from "@/types/auth";
import type { CalendarPage, Draft } from "@/lib/calendar/contract";

vi.mock("@/lib/firebase/admin", async (original) => ({
  ...await original<typeof import("@/lib/firebase/admin")>(), verifyFirebaseToken: vi.fn(),
}));

const url = process.env.TEST_DATABASE_URL;
const enabled = !!url && ["127.0.0.1", "localhost"].includes(new URL(url).hostname)
  && /(?:^|[_/-])(test|ci)(?:$|[_-])/.test(new URL(url).pathname);
if (enabled) process.env.DATABASE_URL = url;
const ids = Object.fromEntries(APP_USER_ROLES.map((r) => [r, randomUUID()])) as Record<AppUserRole, string>;
const base = "http://localhost/api/calendar";
const groupId = randomUUID();
const draft: Draft = {
  title: "Research notes", description: "", category: "Meeting", priority: "Normal", location: "", link: "",
  allDay: false, zone: "Asia/Colombo", start: "2030-06-01T10:00", end: "2030-06-01T11:00",
  repeat: "NONE", until: null, reminder: 15, cancelled: false, subtasks: [], audience: "PRIVATE", targets: [], groupId: null,
};

function request(role: AppUserRole, body?: unknown, extra = "") {
  const headers = { authorization: "Bearer " + role, "x-calendar-viewer": ids[role], "content-type": "application/json" };
  return body ? POST(new NextRequest(base, { method: "POST", headers, body: JSON.stringify(body) }))
    : GET(new NextRequest(base + "?from=2030-06-01&to=2030-06-30&zone=UTC" + extra, { headers }));
}
async function list(role: AppUserRole, extra = "") {
  const response = await request(role, undefined, extra);
  expect(response.status).toBe(200);
  return (await response.json() as CalendarPage).entries;
}
const create = (changes: Partial<Draft>) => ({ action: "create", requestId: randomUUID(), draft: { ...draft, ...changes } });
async function save(role: AppUserRole, body: unknown) {
  const response = await request(role, body);
  expect(response.status).toBe(200);
  return (await response.json() as { id: string }).id;
}

describe.skipIf(!enabled)("calendar HTTP handlers with PostgreSQL", () => {
  beforeAll(async () => {
    vi.mocked(verifyFirebaseToken).mockImplementation(async (role) => ({ uid: ids[role as AppUserRole], role }) as VerifiedFirebaseToken);
    await prisma.user.createMany({ data: APP_USER_ROLES.map((role) => ({
      id: ids[role], role, displayName: role, firebaseUid: ids[role], email: ids[role] + "@example.test",
    })) });
    await prisma.student.create({ data: { userId: ids.STUDENT, enrollmentDate: new Date(), programType: "PHD" } });
    await prisma.directConversation.create({ data: { id: groupId,
      group: { create: { name: "Committee", scope: "COMMITTEE", ownerUserId: ids.HOD } },
      memberships: { create: [{ userId: ids.HOD }, { userId: ids.EXAMINER }] },
    } });
  });

  afterAll(async () => {
    const users = Object.values(ids);
    // The database intentionally retains the append-only audit trace.
    await prisma.directConversation.deleteMany({ where: { id: groupId } });
    await prisma.student.deleteMany({ where: { userId: ids.STUDENT } });
    await prisma.calendarItem.deleteMany({ where: { ownerId: { in: users } } });
    await prisma.notification.deleteMany({ where: { recipientId: { in: users } } });
    await prisma.user.updateMany({ where: { id: { in: users } }, data: { isActive: false, firebaseUid: null } });
    await prisma.user.deleteMany({ where: { id: { in: [ids.EXAMINER, ids.STUDENT, ids.SUPERVISOR] } } });
  });

  it("requires authentication, rejects malformed input and cannot mutate a source key", async () => {
    expect((await GET(new NextRequest(base))).status).toBe(401);
    for (const body of [create({ start: "2030-02-30T10:00" }), create({ end: draft.start }), create({ zone: "Bad/Zone" }),
      create({ link: "javascript:alert(1)" }), { action: "delete", id: "progress:xyz", revision: 1 }]) {
      expect((await request("STUDENT", body)).status).toBe(400);
    }
  });

  it("keeps private records owner-only even for admins, retries once, rejects stale edits and deletes", async () => {
    const body = create({});
    const id = await save("STUDENT", body);
    expect(await save("STUDENT", body)).toBe(id);
    expect((await list("STUDENT")).filter((e) => e.id === id)).toHaveLength(1);
    expect((await list("ADMINISTRATOR")).some((e) => e.id === id)).toBe(false);
    const remove = { id, revision: 1, action: "delete" };
    expect((await request("ADMINISTRATOR", remove)).status).toBe(404);
    await save("STUDENT", { id, revision: 1, action: "update", draft: { ...draft, title: "Edited" } });
    expect((await request("STUDENT", remove)).status).toBe(409);
    await save("STUDENT", { ...remove, revision: 2 });
    expect((await list("STUDENT")).some((e) => e.id === id)).toBe(false);
  });

  it("enforces publishers, programme enrolment, role and explicit recipients", async () => {
    const input = create({ audience: "PROGRAMME", targets: ["PHD"] });
    expect((await request("HOD", input)).status).toBe(403);
    const programme = await save("ADMINISTRATOR", input);
    const roles = await save("ADMINISTRATOR", create({ audience: "ROLES", targets: ["EXAMINER"] }));
    const invited = await save("HOD", create({ audience: "INVITED", targets: [ids.STUDENT] }));
    expect((await list("STUDENT")).map((e) => e.id)).toEqual(expect.arrayContaining([programme, invited]));
    expect((await list("STUDENT")).some((e) => e.id === roles)).toBe(false);
    expect((await list("EXAMINER")).find((e) => e.id === roles)?.edit).toBeUndefined();
    expect((await list("ADMINISTRATOR")).some((e) => e.id === programme || e.id === invited)).toBe(false);
    expect((await list("ADMINISTRATOR", "&published=yes")).find((e) => e.id === programme)?.edit).toBeDefined();
    expect((await request("STUDENT", { action: "delete", id: programme, revision: 1 })).status).toBe(404);
  });

  it("uses current group authority and membership, including removal", async () => {
    const input = create({ audience: "GROUP", groupId });
    expect((await request("EXAMINER", input)).status).toBe(403);
    const id = await save("HOD", input);
    expect((await list("EXAMINER")).find((e) => e.id === id)?.source).toBe("Group");
    expect((await list("ADMINISTRATOR")).some((e) => e.id === id)).toBe(false);
    await prisma.messagingMembership.updateMany({ where: { userId: ids.EXAMINER, conversationId: groupId }, data: { endedAt: new Date() } });
    expect((await list("EXAMINER")).some((e) => e.id === id)).toBe(false);
  });

  it("supports unscheduled tasks and independent recurring checklist progress", async () => {
    const unscheduled = await save("SUPERVISOR", create({ category: "Task", start: null, end: null, reminder: null }));
    expect((await list("SUPERVISOR")).find((e) => e.id === unscheduled)?.day).toBe("");
    const sub = randomUUID();
    const id = await save("SUPERVISOR", create({ category: "Task", repeat: "WEEKLY", end: draft.start, subtasks: [{ id: sub, title: "Read" }] }));
    const change = { action: "progress", id, revision: 1, day: "2030-06-01", done: true, checked: [sub] };
    await save("SUPERVISOR", change);
    const entries = (await list("SUPERVISOR")).filter((e) => e.id === id);
    expect(entries[0]).toMatchObject({ status: "Completed", checked: [sub] });
    expect(entries[1].status).toBe("Open");
    await save("SUPERVISOR", { ...change, revision: 2, done: false });
    expect((await list("SUPERVISOR")).find((e) => e.id === id)?.status).toBe("Open");
  });
  it("delivers exactly once, skips cancellations and honors live membership", async () => {
    const at = new Date("2030-06-01T04:15:00Z");
    const event = create({ repeat: "WEEKLY", title: "Colloquium" });
    const id = await save("EXAMINER", event);
    const tick = (key: string) => withSerializableRetry((db) => deliverSeries(db, key, at));
    expect(await tick(id)).toBe(1);
    expect(await tick(id)).toBe(0);
    expect((await prisma.calendarItem.findUnique({ where: { id } }))?.nextFireAt).toEqual(new Date("2030-06-08T04:15Z"));
    expect(await prisma.notification.count({ where: { recipientId: ids.EXAMINER, message: { startsWith: "Colloquium" } } })).toBe(1);
    await save("EXAMINER", { action: "update", id, revision: 1, draft: { ...event.draft, cancelled: true } });
    expect(await withSerializableRetry((db) => deliverSeries(db, id, new Date("2030-06-08T04:15Z")))).toBe(0);
    const group = await save("HOD", create({ audience: "GROUP", groupId, title: "Staff meeting" }));
    expect(await tick(group)).toBe(1);
    expect(await prisma.notification.count({ where: { recipientId: ids.EXAMINER, message: { startsWith: "Staff meeting" } } })).toBe(0);
  });

  it("lets a recipient privately replace a shared reminder without a duplicate", async () => {
    const id = await save("HOD", create({ audience: "INVITED", targets: [ids.STUDENT], title: "Private override" }));
    const key = "item:" + id + ":once";
    const watch = { action: "watch", key, minutes: 60 };
    expect((await request("ADMINISTRATOR", watch)).status).toBe(404);
    await save("STUDENT", watch);
    expect((await list("STUDENT")).find((e) => e.id === id)?.override).toBe(60);
    expect(await withSerializableRetry((db) => deliverWatches(db, ids.STUDENT, new Date("2030-06-01T03:30Z")))).toBe(1);
    expect(await withSerializableRetry((db) => deliverSeries(db, id, new Date("2030-06-01T04:15Z")))).toBe(1);
    expect(await prisma.notification.count({ where: { recipientId: ids.STUDENT, title: "Calendar reminder", message: { startsWith: "Private override" } } })).toBe(1);
  });

  it("resolves watched dates afresh and does not send stale reminders", async () => {
    const { id: studentId } = await prisma.student.findUniqueOrThrow({ where: { userId: ids.STUDENT } });
    const { id } = await prisma.studentMilestone.create({ data: { studentId, dueDate: new Date("2030-06-05T12:00Z"), sequenceNumber: 2 } });
    const input = { action: "watch", key: "progress:" + id, minutes: 60 };
    expect((await request("EXAMINER", input)).status).toBe(404);
    await save("STUDENT", input);
    await prisma.studentMilestone.update({ where: { id }, data: { dueDate: new Date("2030-06-07T12:00Z") } });
    const fire = (day: string) => withSerializableRetry((db) => deliverWatches(db, ids.STUDENT, new Date(day + "T11:00Z")));
    expect(await fire("2030-06-05")).toBe(1);
    expect(await prisma.notification.count({ where: { recipientId: ids.STUDENT, title: "Academic reminder" } })).toBe(0);
    expect(await fire("2030-06-07")).toBe(1);
    expect(await fire("2030-06-07")).toBe(0);
  });
});
