import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("firebase-admin/app", () => ({
  cert: vi.fn(() => "mock-cert"),
  getApps: vi.fn(() => [{ name: "pglms-firebase-admin" }]),
  initializeApp: vi.fn(),
}));

vi.mock("firebase-admin/auth", () => ({
  getAuth: vi.fn(),
}));

vi.mock("@/lib/prisma/client", () => ({
  prisma: {
    user: {
      findUnique: vi.fn(),
    },
  },
}));

import { NextResponse } from "next/server";
import { getAuth } from "firebase-admin/auth";

import type { WithAuthContext } from "@/lib/firebase/with-auth";
import { withAuth } from "@/lib/firebase/with-auth";
import { prisma } from "@/lib/prisma/client";

describe("withAuth", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("calls the wrapped handler when the verified role matches", async () => {
    vi.mocked(getAuth).mockReturnValue({
      verifyIdToken: vi.fn().mockResolvedValue({
        uid: "firebase-admin-1",
        email: "admin@example.com",
        role: "ADMINISTRATOR",
      }),
    } as never);

    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: "db-admin-1",
      firebaseUid: "firebase-admin-1",
      email: "admin@example.com",
      isActive: true,
      role: "ADMINISTRATOR",
    } as never);

    const handler = vi.fn(
      async (
        _request: Request,
        context: WithAuthContext,
      ) =>
      NextResponse.json({
        uid: context.auth.uid,
        role: context.auth.role,
      }),
    );

    const guardedHandler = withAuth(handler, ["ADMINISTRATOR"]);
    const response = await guardedHandler(
      new Request("http://localhost/api/test", {
        headers: {
          authorization: "Bearer admin-token",
        },
      }) as never,
      { params: Promise.resolve({}) },
    );

    expect(handler).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      uid: "firebase-admin-1",
      role: "ADMINISTRATOR",
    });
  });

  it("returns 403 when the verified role is not allowed", async () => {
    vi.mocked(getAuth).mockReturnValue({
      verifyIdToken: vi.fn().mockResolvedValue({
        uid: "firebase-student-1",
        email: "student@example.com",
        role: "STUDENT",
      }),
    } as never);

    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: "db-student-1",
      firebaseUid: "firebase-student-1",
      email: "student@example.com",
      isActive: true,
      role: "STUDENT",
    } as never);

    const handler = vi.fn(async () => NextResponse.json({ ok: true }));
    const guardedHandler = withAuth(handler, ["ADMINISTRATOR"]);
    const response = await guardedHandler(
      new Request("http://localhost/api/test", {
        headers: {
          authorization: "Bearer student-token",
        },
      }) as never,
      { params: Promise.resolve({}) },
    );

    expect(handler).not.toHaveBeenCalled();
    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      error: "Forbidden.",
    });
  });

  it("returns 401 for missing or invalid tokens", async () => {
    vi.mocked(getAuth).mockReturnValue({
      verifyIdToken: vi.fn().mockRejectedValue({ code: "auth/id-token-expired" }),
    } as never);

    const handler = vi.fn(async () => NextResponse.json({ ok: true }));
    const guardedHandler = withAuth(handler, ["ADMINISTRATOR"]);

    const missingTokenResponse = await guardedHandler(
      new Request("http://localhost/api/test") as never,
      { params: Promise.resolve({}) },
    );

    const invalidTokenResponse = await guardedHandler(
      new Request("http://localhost/api/test", {
        headers: {
          authorization: "Bearer expired-token",
        },
      }) as never,
      { params: Promise.resolve({}) },
    );

    expect(handler).not.toHaveBeenCalled();
    expect(missingTokenResponse.status).toBe(401);
    expect(invalidTokenResponse.status).toBe(401);
  });

  it("accepts a valid session cookie when no bearer token is present", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-01T10:00:00.000Z"));

    vi.mocked(getAuth).mockReturnValue({
      verifySessionCookie: vi.fn().mockResolvedValue({
        uid: "firebase-supervisor-2",
        email: "supervisor@example.com",
        role: "SUPERVISOR",
      }),
    } as never);

    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: "db-supervisor-2",
      firebaseUid: "firebase-supervisor-2",
      email: "supervisor@example.com",
      isActive: true,
      role: "SUPERVISOR",
    } as never);

    const handler = vi.fn(
      async (_request: Request, context: WithAuthContext) =>
        NextResponse.json({
          uid: context.auth.uid,
          role: context.auth.role,
        }),
    );

    const guardedHandler = withAuth(handler, ["SUPERVISOR"]);
    const response = await guardedHandler(
      new Request("http://localhost/api/test", {
        headers: {
          cookie: `pglms_session=session-cookie-token; pglms_session_activity=${new Date(
            "2026-05-01T09:59:00.000Z",
          ).getTime()}`,
        },
      }) as never,
      { params: Promise.resolve({}) },
    );

    expect(handler).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      uid: "firebase-supervisor-2",
      role: "SUPERVISOR",
    });

    vi.useRealTimers();
  });

  it("rejects a Firebase role claim that does not match the local user role", async () => {
    vi.mocked(getAuth).mockReturnValue({
      verifyIdToken: vi.fn().mockResolvedValue({
        uid: "firebase-user-3",
        email: "user@example.com",
        role: "ADMINISTRATOR",
      }),
    } as never);

    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: "db-user-3",
      firebaseUid: "firebase-user-3",
      email: "user@example.com",
      isActive: true,
      role: "STUDENT",
    } as never);

    const handler = vi.fn(async () => NextResponse.json({ ok: true }));
    const response = await withAuth(handler, ["ADMINISTRATOR"])(
      new Request("http://localhost/api/test", {
        headers: {
          authorization: "Bearer elevated-token",
        },
      }) as never,
      { params: Promise.resolve({}) },
    );

    expect(handler).not.toHaveBeenCalled();
    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      error: "Your session role is out of date. Please sign in again.",
    });
  });

  it("requires a matching same-origin CSRF token for cookie-authenticated mutations", async () => {
    vi.mocked(getAuth).mockReturnValue({
      verifySessionCookie: vi.fn().mockResolvedValue({
        uid: "firebase-supervisor-4",
        email: "supervisor@example.com",
        role: "SUPERVISOR",
      }),
    } as never);

    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: "db-supervisor-4",
      firebaseUid: "firebase-supervisor-4",
      email: "supervisor@example.com",
      isActive: true,
      role: "SUPERVISOR",
    } as never);

    const handler = vi.fn(async () => NextResponse.json({ ok: true }));
    const guardedHandler = withAuth(handler, ["SUPERVISOR"]);
    const baseCookie = `pglms_session=session-cookie-token; pglms_session_activity=${Date.now()}`;

    const rejectedResponse = await guardedHandler(
      new Request("http://localhost/api/test", {
        method: "POST",
        headers: {
          origin: "http://localhost",
          cookie: baseCookie,
        },
      }) as never,
      { params: Promise.resolve({}) },
    );

    const acceptedResponse = await guardedHandler(
      new Request("http://localhost/api/test", {
        method: "POST",
        headers: {
          origin: "http://localhost",
          "x-pglms-csrf": "csrf-token",
          cookie: `${baseCookie}; pglms_csrf=csrf-token`,
        },
      }) as never,
      { params: Promise.resolve({}) },
    );

    expect(rejectedResponse.status).toBe(403);
    expect(acceptedResponse.status).toBe(200);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("rejects an expired inactivity cookie even when the session cookie exists", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-01T10:00:00.000Z"));

    const handler = vi.fn(async () => NextResponse.json({ ok: true }));
    const guardedHandler = withAuth(handler, ["SUPERVISOR"]);
    const staleActivityAt = new Date("2026-05-01T09:29:59.000Z").getTime();

    const response = await guardedHandler(
      new Request("http://localhost/api/test", {
        headers: {
          cookie: `pglms_session=session-cookie-token; pglms_session_activity=${staleActivityAt}`,
        },
      }) as never,
      { params: Promise.resolve({}) },
    );

    expect(handler).not.toHaveBeenCalled();
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({
      error: "Invalid or expired token.",
    });

    vi.useRealTimers();
  });
});
