import { createHash, createHmac, timingSafeEqual } from "node:crypto";

import { MaintenanceRunStatus } from "@prisma/client";
import { NextResponse } from "next/server";

import { createServerErrorResponse } from "@/lib/http/errors";
import { MAINTENANCE_JOB_NAME } from "@/lib/monitoring/operations-contract";
import { deleteExpiredTraffic } from "@/lib/monitoring/traffic-store";
import { prisma } from "@/lib/prisma/client";
import { markOverdueProgressMilestones } from "@/lib/progress-reports/maintenance";
import { processOutboxBatch } from "@/lib/outbox/service";
import { cleanupExpiredUploadSessions } from "@/lib/uploads/sessions";
import { cleanupAccountAvatars } from "@/lib/account/avatar-storage";
import { cleanupMessageFiles } from "@/lib/messages/attachments";

export const runtime = "nodejs";

const ROUTE_PATH = "/api/cron/maintenance";
const MAX_SIGNATURE_AGE_SECONDS = 5 * 60;
const MINIMUM_CRON_SECRET_BYTES = 32;
const RUN_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const SIGNATURE_PATTERN = /^sha256=([a-f0-9]{64})$/i;

type CronAuthorizationResult =
  | { authorized: true; runKey: string }
  | { authorized: false; message: string; status: 401 | 503 };

function jsonError(message: string, status: 401 | 409 | 503) {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function buildSignaturePayload(timestamp: string, runKey: string) {
  return `${timestamp}\n${runKey}\nPOST\n${ROUTE_PATH}`;
}

function securelyMatches(left: string, right: string) {
  const leftDigest = createHash("sha256").update(left, "utf8").digest();
  const rightDigest = createHash("sha256").update(right, "utf8").digest();
  return timingSafeEqual(leftDigest, rightDigest);
}

function readCronSecret(): string | null {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || Buffer.byteLength(secret, "utf8") < MINIMUM_CRON_SECRET_BYTES) {
    return null;
  }
  return secret;
}

function authorizeSignedPostRequest(request: Request): CronAuthorizationResult {
  const secret = readCronSecret();
  if (!secret) {
    return {
      authorized: false,
      message: "Cron authentication is not configured securely.",
      status: 503,
    };
  }

  const timestamp = request.headers.get("x-cron-timestamp")?.trim() ?? "";
  const runKey = request.headers.get("x-cron-run-key")?.trim() ?? "";
  const signature = request.headers.get("x-cron-signature")?.trim() ?? "";
  const signatureMatch = SIGNATURE_PATTERN.exec(signature);
  if (
    !/^\d{10}$/.test(timestamp) ||
    !RUN_KEY_PATTERN.test(runKey) ||
    !signatureMatch
  ) {
    return { authorized: false, message: "Invalid cron credentials.", status: 401 };
  }

  const requestTimeSeconds = Number(timestamp);
  const currentTimeSeconds = Math.floor(Date.now() / 1000);
  if (
    !Number.isSafeInteger(requestTimeSeconds) ||
    Math.abs(currentTimeSeconds - requestTimeSeconds) > MAX_SIGNATURE_AGE_SECONDS
  ) {
    return { authorized: false, message: "Expired cron credentials.", status: 401 };
  }

  const expectedRunKey = new Date(requestTimeSeconds * 1000)
    .toISOString()
    .slice(0, 10);
  if (runKey !== expectedRunKey) {
    return { authorized: false, message: "Invalid cron run key.", status: 401 };
  }

  const expectedSignature = createHmac("sha256", secret)
    .update(buildSignaturePayload(timestamp, runKey), "utf8")
    .digest();
  const providedSignature = Buffer.from(signatureMatch[1], "hex");
  if (
    providedSignature.length !== expectedSignature.length ||
    !timingSafeEqual(providedSignature, expectedSignature)
  ) {
    return { authorized: false, message: "Invalid cron credentials.", status: 401 };
  }

  return { authorized: true, runKey };
}

function authorizeVercelCronRequest(request: Request): CronAuthorizationResult {
  const secret = readCronSecret();
  if (!secret) {
    return {
      authorized: false,
      message: "Cron authentication is not configured securely.",
      status: 503,
    };
  }

  const providedAuthorization = request.headers.get("authorization") ?? "";
  if (!securelyMatches(providedAuthorization, `Bearer ${secret}`)) {
    return { authorized: false, message: "Invalid cron credentials.", status: 401 };
  }

  return {
    authorized: true,
    runKey: new Date().toISOString().slice(0, 10),
  };
}

function isUniqueConstraintViolation(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2002"
  );
}

async function executeMaintenance(runKey: string, method: "GET" | "POST") {
  let run: { id: string };
  try {
    run = await prisma.maintenanceRun.create({
      data: {
        jobName: MAINTENANCE_JOB_NAME,
        runKey,
        status: MaintenanceRunStatus.RUNNING,
      },
      select: { id: true },
    });
  } catch (error) {
    if (isUniqueConstraintViolation(error)) {
      return jsonError("This maintenance run has already been claimed.", 409);
    }
    return createServerErrorResponse({
      error,
      message: "Unable to claim the maintenance run.",
      route: ROUTE_PATH,
      method,
    });
  }

  try {
    const [overdueProgressMilestones, uploadMaintenance, outboxDelivery, avatarCleanup, trafficRetention, messageFiles] =
      await Promise.all([
        markOverdueProgressMilestones(),
        cleanupExpiredUploadSessions(),
        processOutboxBatch({ workerId: `maintenance:${run.id}` }),
        cleanupAccountAvatars().catch(() => ({ retryRequired: true })),
        deleteExpiredTraffic()
          .then(({ count }) => ({ removed: count }))
          .catch(() => ({ retryRequired: true })),
        cleanupMessageFiles().catch(() => ({ retryRequired: true })),
      ]);
    const result = {
      overdueProgressMilestones,
      uploadMaintenance,
      outboxDelivery,
      trafficRetention,
      ...(avatarCleanup ? { avatarCleanup } : {}),
      ...(messageFiles ? { messageFiles } : {}),
    };

    await prisma.maintenanceRun.update({
      where: { id: run.id },
      data: {
        status: MaintenanceRunStatus.COMPLETED,
        completedAt: new Date(),
        result,
      },
    });

    return NextResponse.json(
      { ok: true, runKey, ...result },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    try {
      await prisma.maintenanceRun.update({
        where: { id: run.id },
        data: {
          status: MaintenanceRunStatus.FAILED,
          failedAt: new Date(),
          errorMessage: "Maintenance task failed.",
        },
      });
    } catch (updateError) {
      await createServerErrorResponse({
        error: updateError,
        message: "Unable to record the failed maintenance run.",
        route: ROUTE_PATH,
        method,
        metadata: { runId: run.id },
      });
    }

    return createServerErrorResponse({
      error,
      message: "Maintenance execution failed.",
      route: ROUTE_PATH,
      method,
      metadata: { runId: run.id },
    });
  }
}

export async function POST(request: Request) {
  const authorization = authorizeSignedPostRequest(request);
  if (!authorization.authorized) {
    return jsonError(authorization.message, authorization.status);
  }
  return executeMaintenance(authorization.runKey, "POST");
}

export async function GET(request: Request) {
  const authorization = authorizeVercelCronRequest(request);
  if (!authorization.authorized) {
    return jsonError(authorization.message, authorization.status);
  }
  return executeMaintenance(authorization.runKey, "GET");
}
