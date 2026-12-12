import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { academicEntries } from "@/lib/calendar/academic";
import { APP_USER_ROLES, type AppUserRole } from "@/types/auth";

const url = process.env.TEST_DATABASE_URL;
const enabled = !!url && ["127.0.0.1", "localhost"].includes(new URL(url).hostname)
  && /(?:^|[_/-])(test|ci)(?:$|[_-])/.test(new URL(url).pathname);

describe.skipIf(!enabled)("academic projection on PostgreSQL", () => {
  it("scopes all five roles and reflects rescheduling, closure and assignment loss", async () => {
    const client = new PrismaClient({ datasourceUrl: url });
    const rollback = new Error("rollback fixture");
    try {
      await client.$transaction(async (db) => {
        const ids = {} as Record<AppUserRole, string>;
        for (const role of APP_USER_ROLES) {
          const id = randomUUID();
          await db.user.create({ data: { id, role, email: id + "@example.test", displayName: role, firebaseUid: id } });
          ids[role] = id;
        }
        const now = new Date("2030-01-02T00:00Z");
        const admin = await db.administrator.create({ data: { userId: ids.ADMINISTRATOR } });
        const supervisor = await db.supervisor.create({ data: { userId: ids.SUPERVISOR } });
        const examiner = await db.examiner.create({ data: { userId: ids.EXAMINER } });
        const student = await db.student.create({ data: { userId: ids.STUDENT, programType: "PHD", enrollmentDate: now } });
        const assignment = await db.supervisorAssignment.create({ data: { studentId: student.id, supervisorId: supervisor.id,
          supervisorUserId: ids.SUPERVISOR, assignedBy: admin.id, effectiveFrom: now } });
        const due = await db.studentMilestone.create({ data: { studentId: student.id, dueDate: new Date("2030-01-01Z"), sequenceNumber: 1 } });
        const thesis = await db.thesis.create({ data: { studentId: student.id, title: "Test", abstract: "Test" } });
        const viva = await db.viva.create({ data: { scheduledDate: now, thesisId: thesis.id, venue: "Hall" } });
        const key = "progress:" + due.id;
        const read = (role: AppUserRole, userId = ids[role]) => academicEntries(db, { role, userId },
          { from: new Date("2030-01-01Z"), before: new Date("2030-02-01Z") }, "UTC", now);
        for (const role of APP_USER_ROLES.filter((r) => r !== "EXAMINER")) {
          expect((await read(role)).find((item) => item.id === key)).toMatchObject({ status: "Overdue", day: "2030-01-01" });
        }
        expect(await read("STUDENT", randomUUID())).toEqual([]);
        expect(await read("EXAMINER")).toEqual([]);
        await db.thesisExaminerAssignment.create({ data: { studentId: student.id, examinerId: examiner.id,
          examinerUserId: ids.EXAMINER, thesisId: thesis.id, status: "ACCEPTED", assignedBy: admin.id } });
        expect((await read("EXAMINER")).map((e) => e.id)).toEqual(["viva:" + viva.id]);
        await db.supervisorAssignment.update({ where: { id: assignment.id }, data: { effectiveTo: now } });
        expect(await read("SUPERVISOR")).toEqual([]);
        await db.studentMilestone.update({ where: { id: due.id }, data: { dueDate: new Date("2030-01-10Z"), status: "APPROVED" } });
        const result = await academicEntries(db, { role: "STUDENT", userId: ids.STUDENT }, { keys: [key] }, "UTC", now);
        expect(result).toMatchObject([{ id: key, day: "2030-01-10", status: "Completed" }]);
        throw rollback;
      }, { timeout: 15000 });
    } catch (error) {
      if (error !== rollback) throw error;
    } finally {
      await client.$disconnect();
    }
  });
});
