import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { trustedAuthOrigin } from "@/lib/auth/email-actions";
import { generateFirebasePasswordSetupLink } from "@/lib/firebase/admin";
import { sendEmail } from "@/lib/email";
import { emailButton, emailNote } from "@/lib/email-layout";
import { prisma } from "@/lib/prisma/client";
import { AccountError } from "./service";

export function passwordRecoveryOrigin() {
  const enabled = process.env.ACCOUNT_PASSWORD_RECOVERY_ENABLED ?? "true";
  if (enabled !== "true" || (process.env.PUBLIC_RATE_LIMIT_SECRET?.trim().length ?? 0) < 32) return null;

  const required = [
    process.env.DATABASE_URL, process.env.PUBLIC_RATE_LIMIT_SECRET, process.env.APP_BASE_URL,
    process.env.SMTP_HOST, process.env.SMTP_PORT, process.env.SMTP_USER, process.env.SMTP_PASS,
    process.env.FIREBASE_PROJECT_ID, process.env.FIREBASE_CLIENT_EMAIL, process.env.FIREBASE_PRIVATE_KEY,
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  ];
  if (required.some((value) => !value?.trim() || /replace[-_ ]?me|example\.invalid/i.test(value))) return null;

  try {
    return trustedAuthOrigin();
  } catch {
    return null;
  }
}

export async function reservePasswordRecovery(request: Request, email: string) {
  const candidate = (request.headers.get(process.env.VERCEL === "1" ? "x-vercel-forwarded-for" : "x-forwarded-for") ?? "")
    .split(",")[0].trim();
  const source = isIP(candidate) ? candidate : "unknown";
  const secret = process.env.PUBLIC_RATE_LIMIT_SECRET!.trim();
  const now = new Date();
  const cutoff = new Date(now.getTime() - 60 * 60 * 1000);
  for (const [dimension, value, limit] of [["source", source, 15], ["address", email, 4]] as const) {
    const key = createHmac("sha256", secret).update(`password-recovery:${dimension}:${value}`).digest("hex");
    const result = await prisma.$queryRaw<{ requestCount: number }[]>`
      INSERT INTO public_request_rate_limits ("keyHash", "windowStart", "requestCount", "updatedAt")
      VALUES (${key}, ${now}, 1, ${now})
      ON CONFLICT ("keyHash") DO UPDATE SET
        "windowStart" = CASE WHEN public_request_rate_limits."windowStart" < ${cutoff}
          THEN ${now} ELSE public_request_rate_limits."windowStart" END,
        "requestCount" = CASE WHEN public_request_rate_limits."windowStart" < ${cutoff}
          THEN 1 ELSE public_request_rate_limits."requestCount" + 1 END,
        "updatedAt" = ${now}
      WHERE public_request_rate_limits."windowStart" < ${cutoff}
        OR public_request_rate_limits."requestCount" < ${limit}
      RETURNING "requestCount"
    `;
    if (!result.length) throw new AccountError("Too many recovery requests. Try again in an hour.", 429);
  }
}

export async function deliverPasswordRecovery(email: string, origin: string) {
  const account = await prisma.user.findUnique({
    where: { email }, select: { isActive: true, firebaseUid: true },
  });
  if (!account?.isActive || !account.firebaseUid) return;
  const actionLink = await generateFirebasePasswordSetupLink(email, origin, "reset");
  const instructions = "We received a request to reset your PGSMS password. Use this one-time link to choose a new password.";
  const notice = "If you did not request a reset, you can ignore this message. Your password will stay the same.";
  const result = await sendEmail({
    to: email,
    subject: "Reset your PGSMS password",
    text: `${instructions}\n\nReset your password: ${actionLink}\n\n${notice}`,
    html: `<p>${instructions}</p>${emailButton("Reset your password", actionLink)}${emailNote(notice)}`,
  });
  // Do not include the recipient, action link or raw provider error in logs.
  if (!result.success) console.warn("Account recovery email delivery was unsuccessful.");
}
