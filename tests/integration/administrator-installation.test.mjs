import { PrismaClient } from "@prisma/client";
import { expect, it, vi } from "vitest";
import { bootstrapAdministrator, verifyAdministrator } from "../../scripts/lib/installation.mjs";

// Separate invocation, never alongside the shared database fixtures.
const url = process.env.PGLMS_INSTALL_TEST_URL;
it.skipIf(!url)("serializes first-admin setup and leaves one verified administrator", async () => {
  const target = new URL(url);
  if (!["127.0.0.1", "localhost"].includes(target.hostname) || target.pathname !== "/pglms_ci" || target.search) {
    throw new Error("The installation test requires an isolated loopback pglms_ci database.");
  }
  const db = new PrismaClient({ datasourceUrl: url });
  const people = new Map();
  const send = vi.fn();
  const auth = {
    async createUser(person) {
      const record = { ...person, uid: "fixture-" + person.email };
      people.set(record.uid, record);
      return record;
    },
    async getUser(uid) { return people.get(uid); },
    async setCustomUserClaims(uid, claims) { people.get(uid).customClaims = claims; },
    async deleteUser(uid) { people.delete(uid); },
  };
  try {
    expect(await db.user.count()).toBe(0);
    expect(await db.programmeRule.count()).toBe(4);
    const results = await Promise.allSettled(["one", "two"].map((name) =>
      bootstrapAdministrator({ prisma: db, auth, send }, {
        email: name + "@campus.test", displayName: name,
      })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(send).toHaveBeenCalledOnce();
    expect(people.size).toBe(1);
    expect(await db.user.count()).toBe(1);
    expect(await db.administrator.count()).toBe(1);
    const user = await verifyAdministrator(db, auth);
    expect(user.email).toBe(send.mock.calls[0][0]);
    expect(await db.$queryRaw`SELECT 1 FROM pg_tables t JOIN pg_roles r ON r.rolname IN ('anon', 'authenticated')
      WHERE t.schemaname = 'public' AND has_table_privilege(r.rolname, format('%I.%I', t.schemaname, t.tablename), 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')`).toEqual([]);
  } finally {
    for (const uid of people.keys()) {
      await db.$transaction([
        db.administrator.deleteMany({ where: { user: { firebaseUid: uid } } }),
        db.user.deleteMany({ where: { firebaseUid: uid } }),
      ]);
    }
    await db.$disconnect();
  }
}, 30000);
