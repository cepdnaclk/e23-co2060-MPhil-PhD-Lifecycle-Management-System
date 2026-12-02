import { createHmac } from "node:crypto";

import { MaintenanceRunStatus } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/http/errors", () => ({
  createServerErrorResponse: vi.fn(async () =>
    Response.json({ error: "Maintenance execution failed." }, { status: 500 }),
  ),
}));

vi.mock("@/lib/prisma/client", () => ({
  prisma: {
    maintenanceRun: {
      create: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock("@/lib/progress-reports/maintenance", () => ({
  markOverdueProgressMilestones: vi.fn(),
}));

vi.mock("@/lib/account/avatar-storage", () => ({
  cleanupAccountAvatars: vi.fn(),
}));

vi.mock("@/lib/monitoring/traffic-store", () => ({
  deleteExpiredTraffic: vi.fn().mockResolvedValue({ count: 3 }),
}));

vi.mock("@/lib/uploads/sessions", () => ({
  cleanupExpiredUploadSessions: vi.fn().mockResolvedValue({
    expiredSessionCount: 0,
    deletedObjectCount: 0,
  }),
}));

vi.mock("@/lib/outbox/service", () => ({
  processOutboxBatch: vi.fn().mockResolvedValue({
    claimed: 0,
    delivered: 0,
    failed: 0,
    deadLettered: 0,
    recoveredStaleLeases: 0,
  }),
}));

import * as cronRoute from "@/app/api/cron/maintenance/route";
import { cleanupAccountAvatars } from "@/lib/account/avatar-storage";
import { deleteExpiredTraffic } from "@/lib/monitoring/traffic-store";
import { prisma } from "@/lib/prisma/client";
import { markOverdueProgressMilestones } from "@/lib/progress-reports/maintenance";

const CRON_SECRET = "s".repeat(48);
const ROUTE_URL = "http://localhost/api/cron/maintenance";

function makeSignedRequest(input?: {
  secret?: string;
  timestamp?: number;
  runKey?: string;
  signature?: string;
}) {
  const timestamp = String(input?.timestamp ?? Math.floor(Date.now() / 1000));
  const runKey =
    input?.runKey ??
    new Date(Number(timestamp) * 1000).toISOString().slice(0, 10);
  const signature =
    input?.signature ??
    createHmac("sha256", input?.secret ?? CRON_SECRET)
      .update(
        `${timestamp}\n${runKey}\nPOST\n/api/cron/maintenance`,
        "utf8",
      )
      .digest("hex");

  return new Request(ROUTE_URL, {
    method: "POST",
    headers: {
      "x-cron-run-key": runKey,
      "x-cron-signature": `sha256=${signature}`,
      "x-cron-timestamp": timestamp,
    },
  });
}

function makeVercelRequest(secret = CRON_SECRET) {
  return new Request(ROUTE_URL, {
    method: "GET",
    headers: { Authorization: `Bearer ${secret}` },
  });
}

describe("/api/cron/maintenance", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("CRON_SECRET", CRON_SECRET);
    vi.mocked(prisma.maintenanceRun.create).mockResolvedValue({
      id: "maintenance-run-1",
    } as never);
    vi.mocked(prisma.maintenanceRun.update).mockResolvedValue({} as never);
    vi.mocked(markOverdueProgressMilestones).mockResolvedValue(4);
    vi.mocked(cleanupAccountAvatars).mockResolvedValue(null);
  });

  it("fails the signed POST closed without a securely configured server secret", async () => {
    vi.stubEnv("CRON_SECRET", "");

    const response = await cronRoute.POST(makeSignedRequest());

    expect(response.status).toBe(503);
    expect(prisma.maintenanceRun.create).not.toHaveBeenCalled();
    expect(markOverdueProgressMilestones).not.toHaveBeenCalled();
  });

  it("rejects an invalid signature before claiming or running work", async () => {
    const response = await cronRoute.POST(
      makeSignedRequest({ signature: "0".repeat(64) }),
    );

    expect(response.status).toBe(401);
    expect(prisma.maintenanceRun.create).not.toHaveBeenCalled();
  });

  it("rejects expired credentials before claiming or running work", async () => {
    const response = await cronRoute.POST(
      makeSignedRequest({
        timestamp: Math.floor(Date.now() / 1000) - 301,
      }),
    );

    expect(response.status).toBe(401);
    expect(prisma.maintenanceRun.create).not.toHaveBeenCalled();
  });

  it("runs maintenance once for a valid signed request", async () => {
    const expectedRunKey = new Date().toISOString().slice(0, 10);
    const response = await cronRoute.POST(makeSignedRequest());

    expect(response.status).toBe(200);
    expect(prisma.maintenanceRun.create).toHaveBeenCalledWith({
      data: {
        jobName: "department-maintenance",
        runKey: expectedRunKey,
        status: MaintenanceRunStatus.RUNNING,
      },
      select: { id: true },
    });
    expect(markOverdueProgressMilestones).toHaveBeenCalledTimes(1);
    expect(cleanupAccountAvatars).toHaveBeenCalledTimes(1);
    expect(prisma.maintenanceRun.update).toHaveBeenCalledWith({
      where: { id: "maintenance-run-1" },
      data: expect.objectContaining({
        status: MaintenanceRunStatus.COMPLETED,
        result: {
          overdueProgressMilestones: 4,
          uploadMaintenance: {
            expiredSessionCount: 0,
            deletedObjectCount: 0,
          },
          outboxDelivery: {
            claimed: 0,
            delivered: 0,
            failed: 0,
            deadLettered: 0,
            recoveredStaleLeases: 0,
          },
          trafficRetention: { removed: 3 },
        },
      }),
    });
    await expect(response.json()).resolves.toMatchObject({
      ok: true,
      runKey: expectedRunKey,
      overdueProgressMilestones: 4,
      uploadMaintenance: {
        expiredSessionCount: 0,
        deletedObjectCount: 0,
      },
    });
  });

  it("records avatar cleanup alongside the other maintenance work", async () => {
    vi.mocked(cleanupAccountAvatars).mockResolvedValueOnce({ removed: 2, pending: 0 });

    const response = await cronRoute.POST(makeSignedRequest());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      ok: true,
      avatarCleanup: { removed: 2, pending: 0 },
      overdueProgressMilestones: 4,
    });
  });

  it("keeps maintenance running when traffic retention fails", async () => {
    vi.mocked(deleteExpiredTraffic).mockRejectedValueOnce(new Error("synthetic cleanup failure"));

    const response = await cronRoute.POST(makeSignedRequest());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      ok: true,
      overdueProgressMilestones: 4,
      trafficRetention: { retryRequired: true },
    });
  });

  it("rejects a replayed run key without duplicate work", async () => {
    vi.mocked(prisma.maintenanceRun.create).mockRejectedValueOnce({
      code: "P2002",
    });

    const response = await cronRoute.POST(makeSignedRequest());

    expect(response.status).toBe(409);
    expect(markOverdueProgressMilestones).not.toHaveBeenCalled();
  });

  it("rejects a caller-chosen run key that does not match the signed UTC day", async () => {
    const response = await cronRoute.POST(
      makeSignedRequest({ runKey: "fresh-key-for-the-same-retry" }),
    );

    expect(response.status).toBe(401);
    expect(prisma.maintenanceRun.create).not.toHaveBeenCalled();
  });

  it("accepts Vercel's bearer-authenticated GET request", async () => {
    const expectedRunKey = new Date().toISOString().slice(0, 10);

    const response = await cronRoute.GET(makeVercelRequest());

    expect(response.status).toBe(200);
    expect(prisma.maintenanceRun.create).toHaveBeenCalledWith({
      data: {
        jobName: "department-maintenance",
        runKey: expectedRunKey,
        status: MaintenanceRunStatus.RUNNING,
      },
      select: { id: true },
    });
    expect(markOverdueProgressMilestones).toHaveBeenCalledTimes(1);
  });

  it("rejects a Vercel GET with a missing or incorrect bearer token", async () => {
    const missing = await cronRoute.GET(new Request(ROUTE_URL));
    const incorrect = await cronRoute.GET(makeVercelRequest("x".repeat(48)));

    expect(missing.status).toBe(401);
    expect(incorrect.status).toBe(401);
    expect(prisma.maintenanceRun.create).not.toHaveBeenCalled();
  });

  it("fails the Vercel GET closed when CRON_SECRET is not secure", async () => {
    vi.stubEnv("CRON_SECRET", "short");

    const response = await cronRoute.GET(makeVercelRequest("short"));

    expect(response.status).toBe(503);
    expect(prisma.maintenanceRun.create).not.toHaveBeenCalled();
  });
});
