import { UserRole } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/firebase/admin", () => ({
  createFirebaseAuthUser: vi.fn(),
  deleteFirebaseAuthUser: vi.fn(),
  generateFirebasePasswordSetupLink: vi.fn(),
  revokeFirebaseRefreshTokens: vi.fn(),
  setCustomClaimsForUser: vi.fn(),
  updateFirebaseAuthUser: vi.fn(),
}));

vi.mock("@/lib/email", () => ({
  notifyEthicsApprovalSubmittedToAdministrator: vi.fn().mockResolvedValue({ success: true }),
  notifyProposalEvaluationSubmittedToAdministrator: vi.fn().mockResolvedValue({ success: true }),
  notifyWelcomeAccountCreated: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock("@/lib/prisma/client", () => ({
  prisma: {
    user: {
      findUnique: vi.fn(),
      count: vi.fn(),
      delete: vi.fn(),
      update: vi.fn(),
    },
    supervisor: {
      create: vi.fn(),
    },
    examiner: {
      create: vi.fn(),
    },
    administrator: {
      create: vi.fn(),
    },
    hod: {
      create: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

import {
  createFirebaseAuthUser,
  deleteFirebaseAuthUser,
  generateFirebasePasswordSetupLink,
  revokeFirebaseRefreshTokens,
  setCustomClaimsForUser,
  updateFirebaseAuthUser,
} from "@/lib/firebase/admin";
import { notifyWelcomeAccountCreated } from "@/lib/email";
import {
  AdminUserManagementError,
  createAdminManagedUser,
  deactivateAdminManagedUser,
} from "@/lib/admin/user-management";
import { prisma } from "@/lib/prisma/client";

describe("admin user management", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(generateFirebasePasswordSetupLink).mockResolvedValue(
      "https://identity.example/setup-account",
    );
  });

  it("blocks a local-only administrator invitation before creating a Firebase identity", async () => {
    vi.stubEnv("APP_BASE_URL", "http://localhost:3000");
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null);
    try {
      await expect(createAdminManagedUser({
        email: "admin@example.test", displayName: "New Admin", role: UserRole.ADMINISTRATOR,
      })).rejects.toMatchObject({ status: 503, message: expect.stringContaining("APP_BASE_URL") });
      expect(createFirebaseAuthUser).not.toHaveBeenCalled();
      expect(notifyWelcomeAccountCreated).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("creates the User and Supervisor records within a single transaction", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null as never);
    vi.mocked(createFirebaseAuthUser).mockResolvedValue({
      uid: "firebase-supervisor-1",
    } as never);
    vi.mocked(prisma.$transaction).mockImplementation(async (callback) => {
      const tx = {
        user: {
          create: vi.fn().mockResolvedValue({
            id: "user-1",
            email: "supervisor@example.com",
            displayName: "Dr. Supervisor",
            role: UserRole.SUPERVISOR,
            isActive: true,
            firebaseUid: "firebase-supervisor-1",
          }),
        },
        supervisor: {
          create: vi.fn().mockResolvedValue({
            id: "supervisor-1",
          }),
        },
        examiner: {
          create: vi.fn(),
        },
        administrator: {
          create: vi.fn(),
        },
      };

      const result = await callback(tx as never);

      expect(tx.user.create).toHaveBeenCalledTimes(1);
      expect(tx.supervisor.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            department: "Computer Engineering",
            specialization: "AI",
          }),
        }),
      );

      return result;
    });

    const result = await createAdminManagedUser({
      email: "supervisor@example.com",
      displayName: "Dr. Supervisor",
      role: UserRole.SUPERVISOR,
      department: "Computer Engineering",
      specialization: "AI",
    });

    expect(result.user.role).toBe(UserRole.SUPERVISOR);
    expect(setCustomClaimsForUser).toHaveBeenCalledWith(
      "firebase-supervisor-1",
      UserRole.SUPERVISOR,
    );
    expect(notifyWelcomeAccountCreated).toHaveBeenCalledTimes(1);
    expect(generateFirebasePasswordSetupLink).toHaveBeenCalledWith("supervisor@example.com", "https://pgsms.example");
    expect(createFirebaseAuthUser).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "supervisor@example.com",
        displayName: "Dr. Supervisor",
      }),
    );
    expect(vi.mocked(createFirebaseAuthUser).mock.calls[0]?.[0]).not.toHaveProperty(
      "password",
    );
    expect(notifyWelcomeAccountCreated).toHaveBeenCalledWith(
      expect.objectContaining({
        accountSetupUrl: "https://identity.example/setup-account",
      }),
    );
  });

  it("deletes the Firebase user if the database insert fails", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null as never);
    vi.mocked(createFirebaseAuthUser).mockResolvedValue({
      uid: "firebase-examiner-1",
    } as never);
    vi.mocked(prisma.$transaction).mockRejectedValue(new Error("DB insert failed"));

    await expect(
      createAdminManagedUser({
        email: "examiner@example.com",
        displayName: "Dr. Examiner",
        role: UserRole.EXAMINER,
      }),
    ).rejects.toThrow("DB insert failed");

    expect(deleteFirebaseAuthUser).toHaveBeenCalledWith("firebase-examiner-1");
  });

  it("creates a dedicated HOD profile and matching Firebase role claim", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null as never);
    vi.mocked(createFirebaseAuthUser).mockResolvedValue({
      uid: "firebase-hod-1",
    } as never);
    const hodCreate = vi.fn().mockResolvedValue({ id: "hod-1" });
    vi.mocked(prisma.$transaction).mockImplementation(async (callback) =>
      callback({
        user: {
          create: vi.fn().mockResolvedValue({
            id: "user-hod-1",
            email: "hod@example.com",
            displayName: "Head of Department",
            role: UserRole.HOD,
            isActive: true,
            firebaseUid: "firebase-hod-1",
          }),
        },
        student: { create: vi.fn() },
        supervisor: { create: vi.fn() },
        examiner: { create: vi.fn() },
        administrator: { create: vi.fn() },
        hod: { create: hodCreate },
      } as never),
    );

    const result = await createAdminManagedUser({
      email: "hod@example.com",
      displayName: "Head of Department",
      role: UserRole.HOD,
      department: "Computer Engineering",
    });

    expect(result.user.role).toBe(UserRole.HOD);
    expect(hodCreate).toHaveBeenCalledWith({
      data: {
        userId: "user-hod-1",
        department: "Computer Engineering",
      },
    });
    expect(setCustomClaimsForUser).toHaveBeenCalledWith(
      "firebase-hod-1",
      "HOD",
    );
  });

  it("removes the created database user if claim assignment fails", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null as never);
    vi.mocked(createFirebaseAuthUser).mockResolvedValue({
      uid: "firebase-admin-claim-failure",
    } as never);
    vi.mocked(prisma.$transaction).mockImplementation(async (callback) => {
      const tx = {
        user: {
          create: vi.fn().mockResolvedValue({
            id: "user-claim-failure",
            email: "admin@example.com",
            displayName: "Admin Person",
            role: UserRole.ADMINISTRATOR,
            isActive: true,
            firebaseUid: "firebase-admin-claim-failure",
          }),
        },
        supervisor: {
          create: vi.fn(),
        },
        examiner: {
          create: vi.fn(),
        },
        administrator: {
          create: vi.fn().mockResolvedValue({
            id: "administrator-claim-failure",
          }),
        },
      };

      return callback(tx as never);
    });
    vi.mocked(setCustomClaimsForUser).mockRejectedValue(
      new Error("Claim assignment failed"),
    );

    await expect(
      createAdminManagedUser({
        email: "admin@example.com",
        displayName: "Admin Person",
        role: UserRole.ADMINISTRATOR,
      }),
    ).rejects.toThrow("Claim assignment failed");

    expect(deleteFirebaseAuthUser).toHaveBeenCalledWith(
      "firebase-admin-claim-failure",
    );
    expect(prisma.user.delete).toHaveBeenCalledWith({
      where: {
        id: "user-claim-failure",
      },
    });
  });

  it("refuses self-deactivation or removing the only linked administrator", async () => {
    await expect(deactivateAdminManagedUser("me", "me")).rejects.toMatchObject({ status: 403 });
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: "other", isActive: true, role: UserRole.ADMINISTRATOR,
    } as never);
    vi.mocked(prisma.$transaction).mockImplementation(async (run) => run(prisma as never));
    vi.mocked(prisma.user.count).mockResolvedValue(0);
    await expect(deactivateAdminManagedUser("other", "me")).rejects.toMatchObject({ status: 409 });
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(updateFirebaseAuthUser).not.toHaveBeenCalled();
  });

  it("deactivation disables both database and Firebase login state", async () => {
    vi.mocked(prisma.$transaction).mockImplementation(async (run) => run(prisma as never));
    vi.mocked(prisma.user.count).mockResolvedValue(1);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: "user-7",
      firebaseUid: "firebase-admin-7",
      role: UserRole.ADMINISTRATOR,
      isActive: true,
    } as never);
    vi.mocked(prisma.user.update).mockResolvedValue({
      id: "user-7",
      email: "admin@example.com",
      displayName: "Admin User",
      role: UserRole.ADMINISTRATOR,
      isActive: false,
      firebaseUid: "firebase-admin-7",
    } as never);

    const result = await deactivateAdminManagedUser("user-7", "other-admin");

    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "user-7" },
        data: { isActive: false },
      }),
    );
    expect(updateFirebaseAuthUser).toHaveBeenCalledWith("firebase-admin-7", {
      disabled: true,
    });
    expect(revokeFirebaseRefreshTokens).toHaveBeenCalledWith(
      "firebase-admin-7",
    );
    expect(result.isActive).toBe(false);
  });

  it("rejects attempts to create a student from the admin flow", async () => {
    await expect(
      createAdminManagedUser({
        email: "student@example.com",
        displayName: "Student User",
        role: UserRole.STUDENT as never,
      }),
    ).rejects.toBeInstanceOf(AdminUserManagementError);
  });
});
