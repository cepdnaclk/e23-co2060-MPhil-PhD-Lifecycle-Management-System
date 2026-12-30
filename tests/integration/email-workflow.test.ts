import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("nodemailer", () => ({
  default: {
    createTransport: vi.fn(),
  },
}));

vi.mock("@/lib/prisma/client", () => ({
  prisma: {
    notificationLog: {
      create: vi.fn(),
    },
  },
}));

import nodemailer from "nodemailer";

import {
  notifyProposalStatusChange,
  notifyWelcomeAccountCreated,
  resetEmailTransporterForTests,
  sendEmailInBackground,
} from "@/lib/email";
import { prisma } from "@/lib/prisma/client";

describe("email workflow integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetEmailTransporterForTests();
    process.env.SMTP_HOST = "smtp.example.com";
    process.env.SMTP_PORT = "587";
    process.env.SMTP_USER = "mailer@example.com";
    process.env.SMTP_PASS = "secret";
    process.env.SMTP_FROM = "PGSMS <mailer@example.com>";
  });

  it("delivers a branded HOD invitation with the embedded seal and a plain-text alternative", async () => {
    const sendMail = vi.fn().mockResolvedValue({ messageId: "welcome" });
    vi.mocked(nodemailer.createTransport).mockReturnValue({ sendMail } as never);
    vi.stubEnv("APP_BASE_URL", "https://pgsms.example");
    try {
      const accountSetupUrl = "https://pgsms.example/set-password?mode=resetPassword&oobCode=sample";
      const result = await notifyWelcomeAccountCreated({
        recipientUserId: "hod-1", to: "hod@example.test", roleLabel: "HOD",
        recipientName: "Dr. A & B <test>", accountSetupUrl,
      });
      expect(result.success).toBe(true);
      expect(sendMail).toHaveBeenCalledTimes(1);
      const [message] = sendMail.mock.calls[0];
      expect(message.subject).toBe("Your head of department account is ready");
      expect(message.html).toContain("University of Peradeniya");
      expect(message.html).toContain("Welcome to PGSMS");
      expect(message.html).toContain("Dr. A &amp; B &lt;test&gt;");
      expect(message.html).toContain("<strong>Head of Department</strong>");
      expect(message.html).toContain('bgcolor="#721c24"');
      expect(message.html).toContain("#ffb606");
      expect(message.html).toMatch(/<a href="https:\/\/pgsms\.example\/set-password\?mode=resetPassword&amp;oobCode=sample" style="[^"]+">Set your password/);
      expect(message.html).toContain('href="https://pgsms.example/forgot-password"');
      expect(message.html.match(/<a /g)).toHaveLength(2);
      expect(message.attachments).toHaveLength(1);
      const [seal] = message.attachments;
      expect(seal.contentType).toBe("image/png");
      expect(seal.contentDisposition).toBe("inline");
      expect(seal.content.length).toBeGreaterThan(0);
      expect(message.html).toContain(`src="cid:${seal.cid}"`);
      expect(message.text).toContain(`Set your password: ${accountSetupUrl}`);
      expect(message.text).toContain("https://pgsms.example/forgot-password");
      expect(message.text).not.toContain("<table");
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("creates a NotificationLog entry automatically for a proposal status workflow", async () => {
    const sendMail = vi.fn().mockResolvedValue({ messageId: "message-2" });
    vi.mocked(nodemailer.createTransport).mockReturnValue({
      sendMail,
    } as never);
    vi.mocked(prisma.notificationLog.create).mockResolvedValue({} as never);

    await notifyProposalStatusChange({
      recipientUserId: "student-user-1",
      to: "student@example.com",
      studentName: "Student One",
      proposalTitle: "AI for Education",
      statusLabel: "APPROVED",
    });

    expect(sendMail).toHaveBeenCalledTimes(1);
    const [message] = sendMail.mock.calls[0];
    expect(message.html).toContain("University of Peradeniya");
    expect(message.html).toContain("Proposal status update");
    expect(message.html).toContain("AI for Education");
    expect(prisma.notificationLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          recipientId: "student-user-1",
          event: "PROPOSAL_STATUS_CHANGED",
          deliveryStatus: "SENT",
        }),
      }),
    );
  });

  it("handles asynchronous execution without blocking the caller", async () => {
    let resolveSendMail: ((value: { messageId: string }) => void) | undefined;
    const sendMail = vi.fn(
      () =>
        new Promise<{ messageId: string }>((resolve) => {
          resolveSendMail = resolve;
        }),
    );
    vi.mocked(nodemailer.createTransport).mockReturnValue({
      sendMail,
    } as never);
    vi.mocked(prisma.notificationLog.create).mockResolvedValue({} as never);

    const backgroundPromise = sendEmailInBackground({
      to: "student@example.com",
      subject: "Progress report submitted",
      html: "<p>Submitted</p>",
      text: "Submitted",
      recipientUserId: "supervisor-user-1",
      event: "PROGRESS_REPORT_SUBMITTED",
    });

    await Promise.resolve();

    expect(sendMail).toHaveBeenCalledTimes(1);

    resolveSendMail?.({ messageId: "message-3" });
    await backgroundPromise;

    expect(prisma.notificationLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          recipientId: "supervisor-user-1",
          deliveryStatus: "SENT",
        }),
      }),
    );
  });
});
