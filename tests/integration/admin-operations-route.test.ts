import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

import { GET } from "@/app/api/admin/monitoring/operations/route";
import { authenticateBearerRequest, AuthError } from "@/lib/firebase/auth";
import { isTrafficMonitoringEnabled } from "@/lib/monitoring/traffic-store";
import { APP_USER_ROLES } from "@/types/auth";

const { transaction, query, execute, maintenance, outbox } = vi.hoisted(() => ({
  transaction: vi.fn(),
  query: vi.fn(),
  execute: vi.fn(),
  maintenance: vi.fn(),
  outbox: vi.fn(),
}));
vi.mock("@/lib/prisma/client", () => ({ prisma: { $transaction: transaction } }));
vi.mock("@/lib/monitoring/traffic-store", () => ({ isTrafficMonitoringEnabled: vi.fn() }));
vi.mock("@/lib/firebase/auth", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/firebase/auth")>(),
  authenticateBearerRequest: vi.fn(),
}));

const request = new NextRequest("http://localhost/api/admin/monitoring/operations");

beforeEach(() => {
  vi.resetAllMocks();
  transaction.mockImplementation(async (run) => run({
    $queryRaw: query,
    $executeRaw: execute,
    maintenanceRun: { findFirst: maintenance },
    outboxMessage: { groupBy: outbox },
  }));
  vi.mocked(isTrafficMonitoringEnabled).mockReturnValue(true);
  vi.mocked(authenticateBearerRequest).mockResolvedValue({
    uid: "test-admin",
    userId: "test-admin",
    firebaseUid: "test-admin",
    role: "ADMINISTRATOR",
  });
  query.mockResolvedValue([{ trafficTable: true }]);
  maintenance.mockResolvedValue(null);
  outbox.mockResolvedValue([]);
});

it("rejects anonymous operations checks before querying the database", async () => {
  vi.mocked(authenticateBearerRequest).mockRejectedValueOnce(new AuthError("Missing session", 401));
  const response = await GET(request);
  expect(response.status).toBe(401);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(transaction).not.toHaveBeenCalled();
});

it.each(APP_USER_ROLES.filter((role) => role !== "ADMINISTRATOR"))(
  "restricts the operations check for %s",
  async (role) => {
    vi.mocked(authenticateBearerRequest).mockImplementationOnce(async (_, allowedRoles) => {
      expect(allowedRoles).toEqual(["ADMINISTRATOR"]);
      expect(allowedRoles).not.toContain(role);
      throw new AuthError("Forbidden", 403);
    });
    expect((await GET(request)).status).toBe(403);
    expect(transaction).not.toHaveBeenCalled();
  },
);

it("returns status and counts without exposing records or job details", async () => {
  maintenance.mockResolvedValue({
    status: "FAILED",
    startedAt: new Date("2026-11-30T00:00:00Z"),
    completedAt: null,
    failedAt: new Date("2026-11-30T00:01:00Z"),
    errorMessage: "private synthetic payload",
  });
  outbox.mockResolvedValue([{ status: "FAILED", _count: { _all: 3 } }]);
  const response = await GET(request);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(transaction).toHaveBeenCalledWith(expect.any(Function), { maxWait: 400, timeout: 2500 });
  expect(maintenance).toHaveBeenCalledWith({
    where: { jobName: "department-maintenance" },
    orderBy: { runKey: "desc" },
    select: { status: true, startedAt: true, completedAt: true, failedAt: true },
  });
  await expect(response.json()).resolves.toEqual({
    checkedAt: expect.any(String),
    databaseQueryMs: expect.any(Number),
    collector: "storage-ready",
    maintenance: {
      status: "FAILED",
      startedAt: "2026-11-30T00:00:00.000Z",
      finishedAt: "2026-11-30T00:01:00.000Z",
    },
    notificationRecovery: { failed: 3, deadLetter: 0 },
  });
});

it("distinguishes disabled collection, missing storage and failed checks", async () => {
  query.mockResolvedValue([{ trafficTable: false }]);
  await expect((await GET(request)).json()).resolves.toMatchObject({ collector: "storage-missing" });

  vi.mocked(isTrafficMonitoringEnabled).mockReturnValue(false);
  await expect((await GET(request)).json()).resolves.toMatchObject({ collector: "disabled", maintenance: null });

  query.mockRejectedValue(new Error("private synthetic diagnostic details"));
  const failed = await GET(request);
  expect(failed.status).toBe(503);
  await expect(failed.json()).resolves.toEqual({ error: "System check is unavailable." });
});
