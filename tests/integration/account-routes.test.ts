import { Prisma } from "@prisma/client";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppUserRole } from "@/types/auth";

const { findUnique, findFirst, upsert, accountModelAvailable, verify, institutions } = vi.hoisted(() => ({
  findUnique: vi.fn(),
  findFirst: vi.fn(),
  upsert: vi.fn(),
  accountModelAvailable: vi.fn(),
  verify: vi.fn(),
  institutions: {
    administrator: vi.fn(), student: vi.fn(), supervisor: vi.fn(), examiner: vi.fn(), hod: vi.fn(),
  },
}));

vi.mock("@/lib/prisma/client", () => ({
  prisma: {
    user: { findUnique, findFirst },
    get accountSettings() {
      return accountModelAvailable() ? { upsert } : undefined;
    },
    administrator: { findUnique: institutions.administrator },
    student: { findFirst: institutions.student },
    supervisor: { findUnique: institutions.supervisor },
    examiner: { findUnique: institutions.examiner },
    hod: { findUnique: institutions.hod },
  },
}));

vi.mock("@/lib/firebase/admin", () => ({
  SESSION_COOKIE_NAME: "pglms_session",
  verifyFirebaseSessionCookie: verify,
  verifyFirebaseToken: vi.fn(),
}));

import { GET } from "@/app/api/account/route";
import { GET as getIdentity } from "@/app/api/account/identity/route";
import { PATCH as patchProfile } from "@/app/api/account/profile/route";
import { DELETE as resetPreferences, PATCH as patchPreferences } from "@/app/api/account/preferences/route";
import { DEFAULT_ACCOUNT_PREFERENCES, getLandingOptions, resolveLandingPage } from "@/lib/account/model";

function signInAs(role: AppUserRole, isActive = true) {
  verify.mockResolvedValue({ uid: "synthetic-provider-key", role });
  findUnique.mockResolvedValue({ id: "synthetic-owner", firebaseUid: "synthetic-provider-key", role, isActive });
}

function browserRequest(path: string, method = "GET", data?: unknown, authorized = true, csrf = true) {
  const headers = new Headers({ "Content-Type": "application/json", Origin: "https://account.example.test" });
  if (authorized) {
    headers.set("Cookie", `pglms_session=synthetic-session; pglms_session_activity=${Date.now()}; pglms_csrf=csrf-value`);
  }
  if (csrf) headers.set("x-pglms-csrf", "csrf-value");
  return new NextRequest(`https://account.example.test/api/account${path}`, {
    method, headers, ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
  });
}

describe("owner-scoped account routes", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    accountModelAvailable.mockReturnValue(true);
    findFirst.mockResolvedValue({
      displayName: "Official Example", email: "example@example.test",
      accountSettings: null, accountAvatars: [],
    });
    upsert.mockResolvedValue({ ...DEFAULT_ACCOUNT_PREFERENCES, theme: "DARK" });
    signInAs("ADMINISTRATOR");
  });

  it.each([
    ["ADMINISTRATOR", "administrator"],
    ["STUDENT", "student"],
    ["SUPERVISOR", "supervisor"],
    ["EXAMINER", "examiner"],
    ["HOD", "hod"],
  ] as const)("projects only permitted identity and context for %s", async (role, key) => {
    signInAs(role);
    institutions[key].mockResolvedValue(key === "student" ? {
      programType: "MPHIL", studyMode: "FULL_TIME", enrollmentDate: new Date("2026-01-01T00:00:00Z"),
      academicStatus: "ACTIVE", expectedCompletionDate: null, registrations: [],
      supervisorAssignments: [{
        isPrimary: true, supervisor: { user: { displayName: "Official Supervisor", email: "restricted@example.test" } },
      }],
    } : { department: "Engineering" });
    const result = await GET(browserRequest("?userId=other-account"));
    expect(result.status).toBe(200);
    expect(result.headers.get("cache-control")).toBe("private, no-store");
    const body = await result.json();
    expect(body.identity).toEqual({ officialName: "Official Example", email: "example@example.test", role, preferredName: null, avatarUrl: null });
    expect(body.preferences).toEqual(DEFAULT_ACCOUNT_PREFERENCES);
    expect(institutions[key]).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ userId: "synthetic-owner" }),
    }));
    expect(JSON.stringify(body)).not.toMatch(/synthetic-owner|synthetic-provider-key|restricted@example.test/);
    expect(getLandingOptions(role)).toHaveLength(4);
    expect(resolveLandingPage(role, "https://untrusted.example.test")).toBe(getLandingOptions(role)[0].path);
  });

  it("requires an active session and a matching role", async () => {
    expect((await GET(browserRequest("", "GET", undefined, false))).status).toBe(401);
    signInAs("ADMINISTRATOR", false);
    expect((await GET(browserRequest(""))).status).toBe(401);
    signInAs("ADMINISTRATOR");
    verify.mockResolvedValue({ uid: "synthetic-provider-key", role: "HOD" });
    expect((await GET(browserRequest(""))).status).toBe(403);
    expect(findFirst).not.toHaveBeenCalled();
  });

  it("keeps the signed-in account visible while the migration is pending", async () => {
    const missingTable = new Prisma.PrismaClientKnownRequestError("Account tables are missing.", {
      code: "P2021", clientVersion: "test",
    });
    findFirst.mockRejectedValueOnce(missingTable);
    const identity = await getIdentity(browserRequest("/identity"));
    expect(identity.status).toBe(200);
    expect(await identity.json()).toMatchObject({ officialName: "Official Example", avatarUrl: null });
    expect(findFirst).toHaveBeenLastCalledWith({
      where: { id: "synthetic-owner", role: "ADMINISTRATOR", isActive: true },
      select: { displayName: true, email: true },
    });

    findFirst.mockRejectedValueOnce(missingTable);
    const snapshot = await GET(browserRequest(""));
    expect(snapshot.status).toBe(200);
    expect(await snapshot.json()).toMatchObject({ settingsAvailable: false, preferences: DEFAULT_ACCOUNT_PREFERENCES });

    upsert.mockRejectedValueOnce(missingTable);
    const save = await patchPreferences(browserRequest("/preferences", "PATCH", { theme: "LIGHT" }));
    expect(save.status).toBe(503);
  });

  it("uses official identity with a dev server that still has the previous Prisma client", async () => {
    accountModelAvailable.mockReturnValue(false);
    const identity = await getIdentity(browserRequest("/identity"));
    expect(identity.status).toBe(200);
    expect(await identity.json()).toMatchObject({ officialName: "Official Example" });
    expect(findFirst).toHaveBeenCalledExactlyOnceWith({
      where: { id: "synthetic-owner", role: "ADMINISTRATOR", isActive: true },
      select: { displayName: true, email: true },
    });
  });

  it("requires CSRF and permits only the preferred name field", async () => {
    expect((await patchProfile(browserRequest("/profile", "PATCH", { preferredName: "Alex" }, true, false))).status).toBe(403);
    for (const key of ["userId", "role", "isActive", "displayName", "email", "academicStatus"]) {
      expect((await patchProfile(browserRequest("/profile", "PATCH", { preferredName: "Alex", [key]: "managed" }))).status).toBe(400);
    }
    expect(upsert).not.toHaveBeenCalled();
    expect((await patchProfile(browserRequest("/profile", "PATCH", { preferredName: "  Alex   Q.  " }))).status).toBe(200);
    expect(upsert).toHaveBeenLastCalledWith(expect.objectContaining({
      where: { userId: "synthetic-owner" }, update: { preferredName: "Alex Q." },
    }));
  });

  it("validates destinations by role and resets only application and appearance preferences", async () => {
    const patch = (landingPage: string) => patchPreferences(browserRequest("/preferences", "PATCH", { landingPage }));
    expect((await patch("/dashboard/student/progress")).status).toBe(400);
    expect((await patch("//untrusted.example.test")).status).toBe(400);
    expect((await patch("/dashboard/admin/users")).status).toBe(200);
    expect((await resetPreferences(browserRequest("/preferences", "DELETE"))).status).toBe(200);
    expect(upsert).toHaveBeenLastCalledWith(expect.objectContaining({
      where: { userId: "synthetic-owner" }, update: DEFAULT_ACCOUNT_PREFERENCES,
    }));
  });
});
