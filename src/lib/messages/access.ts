import { Prisma } from "@prisma/client";

export const utcNow = Prisma.sql`(CURRENT_TIMESTAMP AT TIME ZONE 'UTC')`;

export class MessageError extends Error {
  constructor(message: string, readonly status: 400 | 403 | 404 | 409 | 429 | 503) {
    super(message);
  }
}

export const notFound = () => new MessageError("Conversation not found.", 404);
export type MessagingDatabase = Pick<Prisma.TransactionClient, "$queryRaw" | "$executeRaw">;

// These fragments share the group and viewer aliases in access, inbox, and fanout queries.
export const groupEligibility = Prisma.sql`(
  g."scope" IS NULL
  OR (g."scope" = 'COMMITTEE' AND viewer."role" <> 'STUDENT')
  OR (g."scope" = 'COHORT' AND (viewer."role" <> 'STUDENT' OR EXISTS (
    SELECT 1 FROM "students" s WHERE s."userId" = viewer."id" AND NOT s."isArchived"
      AND s."academicStatus" IN ('ACTIVE', 'UNDER_REVIEW')
  )))
  OR (g."scope" = 'SUPERVISION' AND (
    viewer."role" IN ('ADMINISTRATOR', 'HOD')
    OR (viewer."role" = 'SUPERVISOR' AND viewer."id" = g."supervisorUserId")
    OR (viewer."role" = 'STUDENT' AND EXISTS (
      SELECT 1 FROM "students" s JOIN "supervisor_assignments" sa ON sa."studentId" = s."id"
      WHERE s."userId" = viewer."id" AND NOT s."isArchived" AND sa."supervisorUserId" = g."supervisorUserId"
        AND sa."effectiveFrom" <= ${utcNow} AND (sa."effectiveTo" IS NULL OR sa."effectiveTo" > ${utcNow})
    ))
  ))
)`;

export const activeMember = Prisma.sql`
  m."endedAt" IS NULL AND viewer."isActive" AND viewer."firebaseUid" IS NOT NULL
  AND (c."firstUserId" IS NOT NULL OR g."conversationId" IS NOT NULL) AND ${groupEligibility}
  AND (g."scope" IS DISTINCT FROM 'SUPERVISION' OR viewer."role" <> 'STUDENT' OR EXISTS (
    SELECT 1 FROM "supervisor_assignments" sa JOIN "students" s ON s."id" = sa."studentId"
    WHERE sa."id" = m."scopeAssignmentId" AND sa."supervisorUserId" = g."supervisorUserId"
      AND s."userId" = viewer."id" AND NOT s."isArchived"
      AND sa."effectiveFrom" <= ${utcNow} AND (sa."effectiveTo" IS NULL OR sa."effectiveTo" > ${utcNow})
  ))
`;

export function membershipJoin(userId: string) {
  return Prisma.sql`
    JOIN "messaging_memberships" m ON m."conversationId" = c."id" AND m."userId" = ${userId}
    JOIN "users" viewer ON viewer."id" = m."userId"
    LEFT JOIN "messaging_groups" g ON g."conversationId" = c."id"
  `;
}

export type ThreadAccess = {
  firstUserId: string | null;
  secondUserId: string | null;
  lastSequence: number;
  joinedSequence: number;
  readSequence: number;
  canManage: boolean;
  isStaff: boolean;
  ownerUserId: string | null;
};

export async function requireThread(database: MessagingDatabase, userId: string, id: string) {
  const [access] = await database.$queryRaw<ThreadAccess[]>`
    SELECT c."firstUserId", c."secondUserId", c."lastSequence", m."joinedSequence", m."readSequence",
      m."canManage" AND viewer."role" <> 'STUDENT' AS "canManage", viewer."role" <> 'STUDENT' AS "isStaff", g."ownerUserId"
    FROM "direct_conversations" c ${membershipJoin(userId)}
    WHERE c."id" = ${id} AND ${activeMember}
  `;
  if (!access) throw notFound();
  return access;
}

export async function lockThread(database: MessagingDatabase, userId: string, id: string) {
  const locked = await database.$queryRaw<{ id: string }[]>`
    SELECT c."id" FROM "direct_conversations" c
    WHERE c."id" = ${id} AND EXISTS (
      SELECT 1 FROM "messaging_memberships" m WHERE m."conversationId" = c."id" AND m."userId" = ${userId} AND m."endedAt" IS NULL
    ) FOR UPDATE
  `;
  if (!locked.length) throw notFound();
  return requireThread(database, userId, id);
}
