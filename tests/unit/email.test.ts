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
  buildExaminerAssignmentTemplate,
  buildProposalStatusChangeTemplate,
  buildWelcomeAccountTemplate,
  resetEmailTransporterForTests,
  sendEmail,
} from "@/lib/email";
import { prisma } from "@/lib/prisma/client";

describe("sendEmail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetEmailTransporterForTests();
    process.env.SMTP_HOST = "smtp.example.com";
    process.env.SMTP_PORT = "587";
    process.env.SMTP_USER = "mailer@example.com";
    process.env.SMTP_PASS = "secret";
    process.env.SMTP_FROM = "PGSMS <mailer@example.com>";
  });

  it("sends email with the correct recipient and subject", async () => {
    const sendMail = vi.fn().mockResolvedValue({ messageId: "message-1" });
    vi.mocked(nodemailer.createTransport).mockReturnValue({
      sendMail,
    } as never);
    vi.mocked(prisma.notificationLog.create).mockResolvedValue({} as never);

    const result = await sendEmail({
      to: "student@example.com",
      subject: "Proposal status updated",
      html: "<p>Hello</p>",
      text: "Hello",
      recipientUserId: "user-1",
      event: "PROPOSAL_STATUS_CHANGED",
    });

    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "student@example.com",
        subject: "Proposal status updated",
      }),
    );
    expect(prisma.notificationLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          recipientId: "user-1",
          subject: "Proposal status updated",
          deliveryStatus: "SENT",
        }),
      }),
    );
    expect(result.success).toBe(true);
  });

  it("rewrites Firebase welcome links in older queued emails at delivery time", async () => {
    vi.stubEnv("APP_BASE_URL", "https://pgsms.example");
    try {
      const sendMail = vi.fn().mockResolvedValue({ messageId: "legacy-welcome" });
      vi.mocked(nodemailer.createTransport).mockReturnValue({ sendMail } as never);
      const original = "https://project.firebaseapp.com/__/auth/action?mode=resetPassword&oobCode=queued-code";
      await sendEmail({
        to: "new@example.com", subject: "Your administrator account is ready",
        text: `Set your password: ${original}`,
        html: `<p><a href="${original.replaceAll("&", "&amp;")}">Set your password</a></p>`,
      });
      expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
        text: "Set your password: https://pgsms.example/set-password?mode=resetPassword&oobCode=queued-code",
        html: expect.stringContaining('href="https://pgsms.example/set-password?mode=resetPassword&amp;oobCode=queued-code"'),
      }));
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it.each([
    ["Set your password", "/set-password?mode=resetPassword&oobCode=one%2Btime"],
    ["Reset your password", "/reset-password?mode=resetPassword&oobCode=two%2Ftime"],
    ["Request a new link", "/forgot-password"],
    ["Submit the protected revision here", "/apply/revise?applicationId=a&token=b"],
    ["Secure thesis download link", "/api/theses/t/download?token=abc"],
  ])("repairs old local links in both mail formats for %s", async (label, path) => {
    const sendMail = vi.fn().mockResolvedValue({ messageId: "queued" });
    vi.mocked(nodemailer.createTransport).mockReturnValue({ sendMail } as never);
    const old = "http://127.0.0.1:3000" + path;
    await sendEmail({
      to: "new@example.com", subject: "PGSMS update",
      text: `${label}: ${old}`,
      html: `<p><a href="${old.replaceAll("&", "&amp;")}">${label}</a></p>`,
    });
    const sent = sendMail.mock.calls[0][0];
    expect(sent.text).toBe(`${label}: https://pgsms.example${path}`);
    expect(sent.html).toContain(`href="https://pgsms.example${path.replaceAll("&", "&amp;")}"`);
    expect(sent.html).not.toContain("127.0.0.1");
  });

  it("never sends an action with an absent or local deployment address", async () => {
    const sendMail = vi.fn();
    vi.mocked(nodemailer.createTransport).mockReturnValue({ sendMail } as never);
    try {
      for (const value of [undefined, "https://localhost:3000"]) {
        vi.stubEnv("APP_BASE_URL", value);
        const result = await sendEmail({
          to: "guest@example.test", subject: "Account setup",
          text: "Set your password: http://localhost:3000/set-password",
          html: '<a href="http://localhost:3000/set-password">Set your password</a>',
        });
        expect(result.success).toBe(false);
      }
      expect(sendMail).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("decodes HTML entities only once for an already escaped URL", async () => {
    const sendMail = vi.fn().mockResolvedValue({ messageId: "escaped" });
    vi.mocked(nodemailer.createTransport).mockReturnValue({ sendMail } as never);
    const url = "https://documents.example/resource?part=1&#39;section";
    const anchor = '<a href="https://documents.example/resource?part=1&amp;#39;section">Document</a>';
    await sendEmail({ to: "student@example.test", subject: "Review", text: url, html: anchor });
    expect(sendMail.mock.calls[0][0].html).toContain(anchor);
    expect(sendMail.mock.calls[0][0].text).toBe(url);
  });

  it("writes FAILED to NotificationLog when the SMTP transporter throws", async () => {
    const sendMail = vi.fn().mockRejectedValue(new Error("SMTP unavailable"));
    vi.mocked(nodemailer.createTransport).mockReturnValue({
      sendMail,
    } as never);
    vi.mocked(prisma.notificationLog.create).mockResolvedValue({} as never);

    const result = await sendEmail({
      to: "student@example.com",
      subject: "Historical system notice",
      html: "<p>Hello</p>",
      text: "Hello",
      recipientUserId: "user-2",
      event: "SYSTEM_NOTICE",
    });

    expect(prisma.notificationLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          recipientId: "user-2",
          deliveryStatus: "FAILED",
          failureReason: "SMTP unavailable",
        }),
      }),
    );
    expect(result.success).toBe(false);
    expect(result.error).toBe("SMTP unavailable");
  });

  it("sends guest email without writing a user-scoped NotificationLog", async () => {
    const sendMail = vi.fn().mockResolvedValue({ messageId: "guest-message-1" });
    vi.mocked(nodemailer.createTransport).mockReturnValue({
      sendMail,
    } as never);

    const result = await sendEmail({
      to: "applicant@example.com",
      subject: "Proposal revision requested",
      html: "<p>Please revise your proposal.</p>",
      text: "Please revise your proposal.",
    });

    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "applicant@example.com",
        subject: "Proposal revision requested",
      }),
    );
    expect(prisma.notificationLog.create).not.toHaveBeenCalled();
    expect(result).toEqual({ success: true, messageId: "guest-message-1" });
  });

  it("writes FAILED to NotificationLog when SMTP configuration is missing", async () => {
    delete process.env.SMTP_HOST;
    vi.mocked(prisma.notificationLog.create).mockResolvedValue({} as never);

    const result = await sendEmail({
      to: "student@example.com",
      subject: "Historical system notice",
      html: "<p>Hello</p>",
      text: "Hello",
      recipientUserId: "user-2",
      event: "SYSTEM_NOTICE",
    });

    expect(prisma.notificationLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          recipientId: "user-2",
          deliveryStatus: "FAILED",
          failureReason:
            "Missing SMTP configuration. Set SMTP_HOST, SMTP_PORT, SMTP_USER, and SMTP_PASS.",
        }),
      }),
    );
    expect(result.success).toBe(false);
    expect(result.error).toBe(
      "Missing SMTP configuration. Set SMTP_HOST, SMTP_PORT, SMTP_USER, and SMTP_PASS.",
    );
  });

  it("removes line breaks from email subjects before sending and logging", async () => {
    const sendMail = vi.fn().mockResolvedValue({ messageId: "message-2" });
    vi.mocked(nodemailer.createTransport).mockReturnValue({
      sendMail,
    } as never);
    vi.mocked(prisma.notificationLog.create).mockResolvedValue({} as never);

    await sendEmail({
      to: "student@example.com",
      subject: "Expected subject\r\nBcc: attacker@example.com",
      html: "<p>Hello</p>",
      text: "Hello",
      recipientUserId: "user-3",
      event: "PROPOSAL_STATUS_CHANGED",
    });

    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: "Expected subject Bcc: attacker@example.com",
      }),
    );
    expect(prisma.notificationLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          subject: "Expected subject Bcc: attacker@example.com",
        }),
      }),
    );
  });
});

describe("email template safety", () => {
  it("uses branded account setup and recovery destinations for Firebase-style welcome links", () => {
    vi.stubEnv("APP_BASE_URL", "https://pgsms.example");
    try {
      const template = buildWelcomeAccountTemplate({
        recipientName: "New Admin", roleLabel: "ADMINISTRATOR",
        accountSetupUrl: "https://project.firebaseapp.com/__/auth/action?mode=resetPassword&oobCode=code&apiKey=key",
      });
      expect(template.html).toContain("https://pgsms.example/set-password?mode=resetPassword&amp;oobCode=code");
      expect(template.html).toContain('href="https://pgsms.example/forgot-password"');
      expect(template.html).toContain("<strong>Administrator</strong>");
      expect(template.text).toContain("Your role is Administrator.");
      expect(template.text).not.toContain("firebaseapp.com");
      expect(template.text).not.toContain("apiKey");
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it("escapes user-controlled HTML in proposal notifications", () => {
    const template = buildProposalStatusChangeTemplate({
      studentName: '<img src=x onerror="alert(1)">',
      proposalTitle: "<script>alert(1)</script>",
      statusLabel: "APPROVED",
      feedback: "<b>unsafe feedback</b>",
    });

    expect(template.html).not.toContain("<script>");
    expect(template.html).not.toContain("<img");
    expect(template.html).not.toContain("<b>unsafe");
    expect(template.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(template.html).toContain("&lt;b&gt;unsafe feedback&lt;/b&gt;");
  });

  it("uses a validated one-time setup link without exposing a password", () => {
    const template = buildWelcomeAccountTemplate({
      recipientName: "New User",
      roleLabel: "SUPERVISOR",
      accountSetupUrl:
        "https://identity.example/action?mode=resetPassword&oobCode=one-time",
    });

    expect(template.html).toContain(
      "https://identity.example/action?mode=resetPassword&amp;oobCode=one-time",
    );
    expect(template.text).toContain("Set your password:");
    expect(template.text.toLowerCase()).not.toContain("temporary password");
  });

  it("rejects executable or credential-bearing links in templates", () => {
    expect(() =>
      buildWelcomeAccountTemplate({
        recipientName: "New User",
        roleLabel: "EXAMINER",
        accountSetupUrl: "javascript:alert(1)",
      }),
    ).toThrow("Email links must use an HTTP(S) URL without credentials.");

    expect(() =>
      buildExaminerAssignmentTemplate({
        examinerName: "Examiner",
        studentName: "Student",
        thesisTitle: "Thesis",
        assignedByName: "Administrator",
        secureDownloadUrl: "https://user:password@example.com/thesis.pdf",
      }),
    ).toThrow("Email links must use an HTTP(S) URL without credentials.");
  });
});
