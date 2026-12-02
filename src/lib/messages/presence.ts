import { prisma } from "@/lib/prisma/client";
import { activeMember, membershipJoin } from "./access";

export async function refreshMessagingPresence(userId: string) {
  await prisma.$executeRaw`
    INSERT INTO "messaging_presence" AS presence ("userId", "expiresAt")
    VALUES (${userId}, statement_timestamp() + interval '65 seconds')
    ON CONFLICT ("userId") DO UPDATE SET "expiresAt" = EXCLUDED."expiresAt"
    WHERE presence."expiresAt" <= statement_timestamp() + interval '45 seconds'
  `;
  const peers = await prisma.$queryRaw<{ userId: string }[]>`
    SELECT p."userId"
    FROM "direct_conversations" c ${membershipJoin(userId)}
    JOIN "messaging_presence" p ON p."userId" = CASE
      WHEN c."firstUserId" = ${userId} THEN c."secondUserId" ELSE c."firstUserId" END
    JOIN "users" peer ON peer."id" = p."userId"
    WHERE ${activeMember} AND c."lastSequence" > 0 AND c."firstUserId" IS NOT NULL
      AND peer."isActive" AND peer."firebaseUid" IS NOT NULL AND p."expiresAt" > statement_timestamp()
  `;
  return { onlinePeers: peers.map((peer) => peer.userId) };
}
