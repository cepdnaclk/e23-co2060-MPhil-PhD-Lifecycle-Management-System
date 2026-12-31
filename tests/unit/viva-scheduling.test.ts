import { ThesisStatus, UserRole } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma/client", () => ({
  prisma: {
    $transaction: vi.fn(),
    lifecycleAuditEvent: { create: vi.fn() },
    outboxMessage: { create: vi.fn().mockResolvedValue({ id: "test-id" }) },
    thesis: {
      findUnique: vi.fn(),
    },
    viva: {
      findUnique: vi.fn().mockResolvedValue(null),
      upsert: vi.fn(),
    },
  },
}));

vi.mock("@/lib/outbox/service", async (original) => ({
  ...await original<typeof import("@/lib/outbox/service")>(),
  processOutboxMessage: vi.fn().mockResolvedValue({ claimed: true, status: "DELIVERED" }),
}));

import { prisma } from "@/lib/prisma/client";
import { scheduleViva } from "@/lib/vivas";

describe("viva scheduling rules", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.$transaction).mockImplementation(async callback => callback(prisma as never));
  });

  const authContext = {
    uid: "admin-firebase",
    userId: "admin-user-1",
    firebaseUid: "admin-firebase",
    role: UserRole.ADMINISTRATOR,
    email: "admin@example.com",
  };

  it("returns an identical schedule without duplicating the audit event or notifications", async () => {
    const input = { thesisId: "thesis-1", venue: "Room 101", scheduledDate: new Date(Date.now() + 86400000) };
    vi.mocked(prisma.thesis.findUnique).mockResolvedValueOnce({ status: ThesisStatus.UNDER_EXAMINATION } as never);
    vi.mocked(prisma.viva.findUnique).mockResolvedValueOnce({ id: "viva-1", ...input } as never);
    await expect(scheduleViva(input, authContext)).resolves.toMatchObject({ id: "viva-1" });
    expect(prisma.viva.upsert).not.toHaveBeenCalled();
    expect(prisma.lifecycleAuditEvent.create).not.toHaveBeenCalled();
    expect(prisma.outboxMessage.create).not.toHaveBeenCalled();
  });

  it("blocks scheduling when the thesis is not under examination", async () => {
    vi.mocked(prisma.thesis.findUnique).mockResolvedValue({
      id: "thesis-1",
      status: ThesisStatus.SUBMITTED,
      title: "Some Thesis",
      student: {
        userId: "student-1",
        user: { email: "student@test.com", displayName: "Student One" },
      },
      examinerAssignments: [],
    } as never);

    const validDateInFuture = new Date();
    validDateInFuture.setDate(validDateInFuture.getDate() + 5);

    await expect(
      scheduleViva(
        {
          thesisId: "thesis-1",
          venue: "Room 101",
          scheduledDate: validDateInFuture,
        },
        authContext,
      ),
    ).rejects.toMatchObject({
      status: 400,
      message:
        "A viva can only be scheduled if the thesis is UNDER_EXAMINATION.",
    });
  });

  it("fails validation if scheduled date is in the past", async () => {
    const pastDate = new Date();
    pastDate.setDate(pastDate.getDate() - 5);

    await expect(
      scheduleViva(
        {
          thesisId: "thesis-1",
          venue: "Room 101",
          scheduledDate: pastDate,
        },
        authContext,
      ),
    ).rejects.toMatchObject({
      status: 400,
      message: "Scheduled date must be in the future",
    });
  });
});
