import "server-only";

import { createHmac } from "node:crypto";
import { prisma } from "@/lib/prisma/client";

const HOUR_MS = 60 * 60 * 1_000;
const USER_LIMIT = 10;
const APP_LIMIT = 200;

class QuotaReached extends Error {}

export async function reserveHelpCompletion(userId: string) {
  const secret = process.env.PUBLIC_RATE_LIMIT_SECRET?.trim();
  if (!secret || secret.length < 32) return false;

  const keyFor = (scope: string) => createHmac("sha256", secret).update(`help-assistant:${scope}`).digest("hex");
  const windowStart = new Date(Math.floor(Date.now() / HOUR_MS) * HOUR_MS);
  try {
    await prisma.$transaction(async (transaction) => {
      for (const [key, limit] of [[keyFor(`user:${userId}`), USER_LIMIT], [keyFor("app"), APP_LIMIT]] as const) {
        const count = await transaction.$executeRaw`
          INSERT INTO "public_request_rate_limits" ("keyHash", "windowStart", "requestCount", "updatedAt")
          VALUES (
            ${key},
            ${windowStart}::timestamptz AT TIME ZONE 'UTC',
            1,
            CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
          )
          ON CONFLICT ("keyHash") DO UPDATE SET
            "windowStart" = EXCLUDED."windowStart",
            "requestCount" = CASE
              WHEN "public_request_rate_limits"."windowStart" < EXCLUDED."windowStart" THEN 1
              ELSE "public_request_rate_limits"."requestCount" + 1
            END,
            "updatedAt" = CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
          WHERE "public_request_rate_limits"."windowStart" < EXCLUDED."windowStart"
             OR ("public_request_rate_limits"."windowStart" = EXCLUDED."windowStart"
                 AND "public_request_rate_limits"."requestCount" < ${limit})
        `;
        if (count !== 1) throw new QuotaReached();
      }
    });
    return true;
  } catch (error) {
    if (error instanceof QuotaReached) return false;
    throw error;
  }
}
