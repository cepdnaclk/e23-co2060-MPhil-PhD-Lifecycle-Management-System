import { Prisma, type MessagingChangeKind } from "@prisma/client";

import { prisma } from "@/lib/prisma/client";
import { activeMember, membershipJoin, type MessagingDatabase } from "./access";
import type { MessagingChange } from "./contract";

export async function recordMessagingChange(database: MessagingDatabase, input: {
  conversationId: string;
  actorId: string;
  kind: MessagingChangeKind;
  sequence?: number;
  personal?: boolean;
  notify?: boolean;
  removedUserId?: string;
}) {
  const recipients = input.personal ? Prisma.sql`AND viewer."id" = ${input.actorId}` : Prisma.empty;
  const removed = input.removedUserId ? Prisma.sql`UNION SELECT ${input.removedUserId}` : Prisma.empty;
  await database.$executeRaw`
    WITH recipients AS (
      SELECT viewer."id" AS "userId" FROM "direct_conversations" c
      JOIN "messaging_memberships" m ON m."conversationId" = c."id"
      JOIN "users" viewer ON viewer."id" = m."userId"
      LEFT JOIN "messaging_groups" g ON g."conversationId" = c."id"
      WHERE c."id" = ${input.conversationId} AND ${activeMember} ${recipients}
      ${removed}
    ), advanced AS (
      INSERT INTO "messaging_feeds" AS feed ("userId", "revision")
      SELECT "userId", 1 FROM recipients ORDER BY "userId"
      ON CONFLICT ("userId") DO UPDATE SET "revision" = feed."revision" + 1
      RETURNING "userId", "revision"
    ), recorded AS (
      INSERT INTO "messaging_changes" ("userId", "revision", "conversationId", "sequence", "kind", "notify", "createdAt")
      SELECT a."userId", a."revision", ${input.conversationId}, ${input.sequence ?? null}::integer,
        ${input.kind}::"MessagingChangeKind", ${input.notify ?? false} AND a."userId" <> ${input.actorId} AND NOT COALESCE(p."muted", false),
        statement_timestamp() AT TIME ZONE 'UTC'
      FROM advanced a
      LEFT JOIN "messaging_preferences" p ON p."userId" = a."userId" AND p."conversationId" = ${input.conversationId}
      RETURNING "userId"
    )
    SELECT pg_notify('pgsms_messaging', "userId") FROM recorded
  `;
}

export async function messagingChanges(userId: string, after: bigint | null) {
  const feed = await prisma.messagingFeed.findUnique({ where: { userId }, select: { revision: true } });
  const frontier = feed?.revision ?? BigInt(0);
  if (after === null || after > frontier) return { revision: frontier.toString(), changes: [], reset: true, more: false };
  const changes = await prisma.messagingChange.findMany({
    where: { userId, revision: { gt: after, lte: frontier } }, orderBy: { revision: "asc" }, take: 51,
    select: { revision: true, conversationId: true, sequence: true, kind: true },
  });
  const page = changes.slice(0, 50);
  // A removed or purged conversation can leave holes in the viewer's stream.
  const reset = page.some(({ revision }, index) => revision !== after + BigInt(index + 1)) ||
    (changes.length <= 50 && (page.at(-1)?.revision ?? after) < frontier);
  const ids = [...new Set(page.map(({ conversationId }) => conversationId))];
  const allowed = ids.length ? await prisma.$queryRaw<{ id: string; joinedSequence: number }[]>`
    SELECT c."id", m."joinedSequence" FROM "direct_conversations" c ${membershipJoin(userId)}
    WHERE c."id" IN (${Prisma.join(ids)}) AND ${activeMember}
  ` : [];
  const joined = new Map(allowed.map(({ id, joinedSequence }) => [id, joinedSequence]));
  if (reset || page.some(({ conversationId, sequence }) => {
    const boundary = joined.get(conversationId);
    return boundary === undefined || (sequence !== null && sequence < boundary);
  })) return { revision: frontier.toString(), changes: [], reset: true, more: false };
  return {
    revision: (page.at(-1)?.revision ?? frontier).toString(),
    changes: page.map(({ conversationId, sequence, kind }): MessagingChange => ({ conversationId, sequence, kind })),
    reset: false,
    more: changes.length > 50,
  };
}
