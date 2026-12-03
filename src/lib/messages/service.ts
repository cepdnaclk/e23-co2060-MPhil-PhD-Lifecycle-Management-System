import { createHash, randomUUID } from "node:crypto";
import { Prisma, type MessagingMessageKind } from "@prisma/client";

import { prisma } from "@/lib/prisma/client";
import { activeMember, lockThread, membershipJoin, MessageError, notFound, requireThread, type MessagingDatabase, type ThreadAccess } from "./access";
import { recordMessagingChange } from "./changes";
import { MESSAGE_ATTACHMENT_TOTAL_LIMIT } from "./contract";
import type { Conversation, ConversationPeer, ConversationSummary, DirectMessage, MessageGroup, MessageRecipient } from "./contract";

const PAGE_SIZE = 30;
const peerSelect = { id: true, displayName: true, role: true, isActive: true, firebaseUid: true } as const;
type PeerRecord = Prisma.UserGetPayload<{ select: typeof peerSelect }>;
type InboxCursor = { updatedAt: Date; id: string; pinned?: boolean };

function projectPeer({ id, displayName, role, isActive, firebaseUid }: PeerRecord): ConversationPeer {
  return { id, displayName, role, isAvailable: isActive && firebaseUid !== null };
}

export async function reserveRequest(
  database: MessagingDatabase,
  userId: string,
  operation: "search" | "start" | "send" | "manage" | "action" | "upload",
) {
  const limit = { search: 20, start: 15, send: 30, manage: 25, action: 60, upload: 15 }[operation];
  const key = createHash("sha256").update(`direct-messaging:${operation}:${userId}`).digest("hex");
  const reserved = await database.$queryRaw<{ requestCount: number }[]>`
    INSERT INTO "public_request_rate_limits" AS bucket ("keyHash", "windowStart", "requestCount", "updatedAt")
    VALUES (${key}, statement_timestamp(), 1, statement_timestamp())
    ON CONFLICT ("keyHash") DO UPDATE SET
      "windowStart" = CASE WHEN bucket."windowStart" <= EXCLUDED."windowStart" - interval '1 minute'
        THEN EXCLUDED."windowStart" ELSE bucket."windowStart" END,
      "requestCount" = CASE WHEN bucket."windowStart" <= EXCLUDED."windowStart" - interval '1 minute'
        THEN 1 ELSE bucket."requestCount" + 1 END,
      "updatedAt" = EXCLUDED."updatedAt"
    WHERE bucket."windowStart" <= EXCLUDED."windowStart" - interval '1 minute'
       OR bucket."requestCount" < ${limit}
    RETURNING "requestCount"
  `;
  if (!reserved.length) throw new MessageError("Too many requests. Try again in a minute.", 429);
}

export async function findRecipients(userId: string, name?: string) {
  await reserveRequest(prisma, userId, "search");
  const search = name ? Prisma.sql`AND "displayName" ILIKE ${`%${escapeLike(name)}%`}` : Prisma.empty;
  return prisma.$queryRaw<MessageRecipient[]>`
    SELECT "id", "displayName", "role" FROM "users"
    WHERE "id" <> ${userId} AND "isActive" AND "firebaseUid" IS NOT NULL ${search}
    ORDER BY lower("displayName"), "id" LIMIT 10
  `;
}

export const escapeLike = (value: string) => value.replace(/[\\%_]/g, "\\$&");

function lockParticipants(transaction: Pick<Prisma.TransactionClient, "$queryRaw">, userId: string, peerId: string) {
  return transaction.$queryRaw<PeerRecord[]>`
    SELECT "id", "displayName", "role", "isActive", "firebaseUid" FROM "users"
    WHERE "id" IN (${userId}, ${peerId}) ORDER BY "id" FOR SHARE
  `;
}

export async function startConversation(userId: string, peerId: string) {
  if (userId === peerId) throw new MessageError("Recipient not found.", 404);
  await reserveRequest(prisma, userId, "start");
  return prisma.$transaction(async (transaction) => {
    const participants = await lockParticipants(transaction, userId, peerId);
    const peer = participants.find((participant) => participant.id === peerId);
    if (!peer || participants.length !== 2 || participants.some((user) => !user.isActive || !user.firebaseUid)) {
      throw new MessageError("Recipient not found.", 404);
    }

    const [firstUserId, secondUserId] = [userId, peerId].sort((left, right) => Buffer.compare(Buffer.from(left), Buffer.from(right)));
    await transaction.$executeRaw`
      INSERT INTO "direct_conversations" ("id", "firstUserId", "secondUserId", "updatedAt")
      VALUES (${randomUUID()}, ${firstUserId}, ${secondUserId}, statement_timestamp() AT TIME ZONE 'UTC')
      ON CONFLICT ("firstUserId", "secondUserId") DO NOTHING
    `;
    const conversation = await transaction.directConversation.findUniqueOrThrow({
      where: { firstUserId_secondUserId: { firstUserId, secondUserId } },
      select: { id: true },
    });
    return { id: conversation.id, peer: projectPeer(peer) };
  });
}

export const visibleMessage = (userId: string) => Prisma.sql`
  d."sequence" >= m."joinedSequence" AND NOT EXISTS (
    SELECT 1 FROM "messaging_hidden_messages" h
    WHERE h."conversationId" = d."conversationId" AND h."sequence" = d."sequence" AND h."userId" = ${userId}
  )
`;

export async function listConversations(userId: string, cursor: InboxCursor | null, archived = false, name?: string, view?: "unread" | "groups") {
  const before = cursor
    ? Prisma.sql`AND (p."pinnedAt" IS NOT NULL, c."updatedAt", c."id") < (${cursor.pinned ?? false}, ${cursor.updatedAt.toISOString()}::timestamp, ${cursor.id})`
    : Prisma.empty;
  const search = name ? Prisma.sql`AND COALESCE(g."name", peer."displayName") ILIKE ${`%${escapeLike(name)}%`}` : Prisma.empty;
  const filter = view === "groups" ? Prisma.sql`AND g."conversationId" IS NOT NULL`
    : view === "unread" ? Prisma.sql`AND (p."manualUnread" OR EXISTS (
      SELECT 1 FROM "direct_messages" d WHERE d."conversationId" = c."id" AND d."senderId" <> ${userId}
        AND d."sequence" > m."readSequence" AND d."withdrawnAt" IS NULL AND ${visibleMessage(userId)}
    ))` : Prisma.empty;
  const rows = await prisma.$queryRaw<{
    id: string; updatedAt: Date; peer: ConversationPeer | null; group: MessageGroup | null; unreadCount: number;
    preferences: NonNullable<Conversation["preferences"]>; preview: Conversation["preview"];
  }[]>`
    SELECT c."id", c."updatedAt",
      CASE WHEN peer."id" IS NOT NULL THEN jsonb_build_object('id', peer."id", 'displayName', peer."displayName", 'role', peer."role",
        'isAvailable', peer."isActive" AND peer."firebaseUid" IS NOT NULL) END AS "peer",
      CASE WHEN g."conversationId" IS NOT NULL THEN jsonb_build_object('name', g."name", 'description', g."description", 'scope', g."scope",
        'ownerUserId', g."ownerUserId", 'canManage', viewer."role" <> 'STUDENT' AND (m."canManage" OR COALESCE(g."ownerUserId" = ${userId}, false)), 'imageId', g."imageId") END AS "group",
      jsonb_build_object('pinned', p."pinnedAt" IS NOT NULL, 'archived', p."archivedAt" IS NOT NULL,
        'muted', COALESCE(p."muted", false), 'manualUnread', COALESCE(p."manualUnread", false)) AS "preferences",
      (SELECT count(*)::int FROM "direct_messages" d WHERE d."conversationId" = c."id"
        AND d."senderId" <> ${userId} AND d."sequence" > m."readSequence" AND d."withdrawnAt" IS NULL
        AND ${visibleMessage(userId)}) AS "unreadCount",
      (SELECT jsonb_build_object('text', left(d."body", 120), 'kind', d."kind") FROM "direct_messages" d
        WHERE d."conversationId" = c."id" AND d."withdrawnAt" IS NULL AND ${visibleMessage(userId)}
        ORDER BY d."sequence" DESC LIMIT 1) AS "preview"
    FROM "direct_conversations" c ${membershipJoin(userId)}
    LEFT JOIN "messaging_preferences" p ON p."userId" = ${userId} AND p."conversationId" = c."id"
    LEFT JOIN "users" peer ON peer."id" = CASE WHEN c."firstUserId" = ${userId} THEN c."secondUserId" ELSE c."firstUserId" END
    WHERE ${activeMember} AND (c."lastSequence" > 0 OR g."conversationId" IS NOT NULL)
      AND (p."archivedAt" IS NOT NULL) = ${archived} ${search} ${filter} ${before}
    ORDER BY (p."pinnedAt" IS NOT NULL) DESC, c."updatedAt" DESC, c."id" DESC LIMIT ${PAGE_SIZE + 1}
  `;
  const conversations = rows.slice(0, PAGE_SIZE).map(({ peer, group, ...row }) => ({ ...row, ...(group ? { group } : { peer: peer! }) }));
  const last = conversations.at(-1);
  const older = rows.length > PAGE_SIZE && last
    ? Buffer.from(`${last.preferences.pinned ? "p:" : ""}${last.updatedAt.toISOString()}/${last.id}`).toString("base64url")
    : null;
  return { conversations, older };
}

export async function hasUnreadMessages(userId: string) {
  const [result] = await prisma.$queryRaw<{ hasUnread: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM "direct_conversations" c ${membershipJoin(userId)}
      LEFT JOIN "messaging_preferences" p ON p."userId" = ${userId} AND p."conversationId" = c."id"
      WHERE ${activeMember} AND p."archivedAt" IS NULL AND (p."manualUnread" OR EXISTS (
        SELECT 1 FROM "direct_messages" d WHERE d."conversationId" = c."id" AND d."senderId" <> ${userId}
          AND d."sequence" > m."readSequence" AND d."withdrawnAt" IS NULL AND ${visibleMessage(userId)}
      ))
    ) AS "hasUnread"
  `;
  return result;
}

const peerIdFor = (access: ThreadAccess, userId: string) => access.firstUserId === userId ? access.secondUserId : access.firstUserId;

export async function conversationIdentity(userId: string, id: string, access: ThreadAccess): Promise<ConversationSummary> {
  const peerId = peerIdFor(access, userId);
  if (peerId) {
    const peer = await prisma.user.findUnique({ where: { id: peerId }, select: peerSelect });
    if (!peer) throw notFound();
    return { id, peer: projectPeer(peer) };
  }
  const group = await prisma.messagingGroup.findUnique({ where: { conversationId: id }, select: {
    name: true, description: true, scope: true, ownerUserId: true, imageId: true,
  } });
  if (!group) throw notFound();
  return { id, group: { ...group, canManage: access.isStaff && (access.canManage || group.ownerUserId === userId) } };
}

export function selectMessages(database: MessagingDatabase, userId: string, id: string, filter = Prisma.empty, ascending = false, limit = PAGE_SIZE + 1) {
  const order = ascending ? Prisma.sql`ASC` : Prisma.sql`DESC`;
  return database.$queryRaw<DirectMessage[]>`
    WITH page AS MATERIALIZED (
      SELECT d.*, m."joinedSequence" AS "historyStart"
      FROM "direct_conversations" c ${membershipJoin(userId)}
      JOIN "direct_messages" d ON d."conversationId" = c."id"
      WHERE c."id" = ${id} AND ${activeMember} AND ${visibleMessage(userId)} ${filter}
      ORDER BY d."sequence" ${order} LIMIT ${limit}
    )
    SELECT d."sequence", d."senderId", d."clientSendId", author."displayName" AS "senderName",
      CASE WHEN d."withdrawnAt" IS NULL THEN d."body" ELSE '' END AS "body",
      d."createdAt", d."kind", d."version", d."editedAt", d."withdrawnAt",
      CASE WHEN d."replyToSequence" IS NOT NULL THEN jsonb_build_object('sequence', d."replyToSequence",
        'senderName', parent_author."displayName", 'excerpt', left(parent."body", 160)) END AS "reply",
      COALESCE((SELECT jsonb_agg(summary ORDER BY summary.emoji) FROM (
        SELECT r.emoji, count(*)::int AS count, bool_or(r."userId" = ${userId}) AS mine FROM "messaging_reactions" r
        WHERE r."conversationId" = d."conversationId" AND r."sequence" = d."sequence" AND d."withdrawnAt" IS NULL
        GROUP BY r.emoji
      ) summary), '[]'::jsonb) AS "reactions",
      COALESCE((SELECT jsonb_agg(jsonb_build_object('id', a."id", 'name', a."name", 'mimeType', a."mimeType", 'sizeBytes', a."sizeBytes") ORDER BY a."id")
        FROM "messaging_attachments" a WHERE a."conversationId" = d."conversationId" AND a."sequence" = d."sequence"
          AND a."state" = 'LINKED' AND d."withdrawnAt" IS NULL), '[]'::jsonb) AS "attachments"
    FROM page d
    JOIN "users" author ON author."id" = d."senderId"
    LEFT JOIN "direct_messages" parent ON parent."conversationId" = d."conversationId" AND parent."sequence" = d."replyToSequence"
      AND parent."sequence" >= d."historyStart" AND parent."withdrawnAt" IS NULL AND NOT EXISTS (
        SELECT 1 FROM "messaging_hidden_messages" h WHERE h."conversationId" = parent."conversationId" AND h."sequence" = parent."sequence" AND h."userId" = ${userId}
      )
    LEFT JOIN "users" parent_author ON parent_author."id" = parent."senderId"
    ORDER BY d."sequence" ${order}
  `;
}

export async function readHistory(userId: string, id: string, before?: number, after?: number) {
  const access = await requireThread(prisma, userId, id);
  const filter = before !== undefined ? Prisma.sql`AND d."sequence" < ${before}`
    : after !== undefined ? Prisma.sql`AND d."sequence" > ${after}` : Prisma.empty;
  const [identity, rows, markers] = await Promise.all([
    conversationIdentity(userId, id, access),
    selectMessages(prisma, userId, id, filter, after !== undefined),
    prisma.$queryRaw<{ firstUnreadSequence: number | null; firstNoticeSequence: number | null; peerReadSequence: number | null; preferences: Conversation["preferences"] }[]>`
      SELECT (SELECT min(d."sequence") FROM "direct_messages" d WHERE d."conversationId" = c."id"
        AND d."senderId" <> ${userId} AND d."sequence" > m."readSequence" AND d."withdrawnAt" IS NULL
        AND ${visibleMessage(userId)}) AS "firstUnreadSequence",
        (SELECT min(n."sequence") FROM "messaging_changes" n JOIN "direct_messages" d
          ON d."conversationId" = n."conversationId" AND d."sequence" = n."sequence"
          WHERE n."userId" = ${userId} AND n."conversationId" = c."id" AND n."notify" AND n."seenAt" IS NULL
          AND d."withdrawnAt" IS NULL AND ${visibleMessage(userId)}) AS "firstNoticeSequence",
        (SELECT other."readSequence" FROM "messaging_memberships" other WHERE other."conversationId" = c."id"
          AND other."userId" = ${peerIdFor(access, userId)}) AS "peerReadSequence",
        jsonb_build_object('pinned', p."pinnedAt" IS NOT NULL, 'archived', p."archivedAt" IS NOT NULL,
          'muted', COALESCE(p."muted", false), 'manualUnread', COALESCE(p."manualUnread", false)) AS "preferences"
      FROM "direct_conversations" c ${membershipJoin(userId)}
      LEFT JOIN "messaging_preferences" p ON p."conversationId" = c."id" AND p."userId" = ${userId}
      WHERE c."id" = ${id} AND ${activeMember}
    `,
  ]);
  if (!markers.length) throw notFound();
  const messages = rows.slice(0, PAGE_SIZE);
  const hasMore = rows.length > PAGE_SIZE;
  if (after === undefined) messages.reverse();
  return { ...identity, messages, older: after === undefined && hasMore ? messages[0].sequence : null,
    hasMoreNewer: after !== undefined && hasMore, readSequence: access.readSequence, ...markers[0] };
}

export async function appendMessage(database: MessagingDatabase, userId: string, id: string, sequence: number, clientSendId: string, body: string, options: {
  kind?: MessagingMessageKind; replyToSequence?: number; attachmentIds?: string[]; sendFingerprint?: string;
} = {}) {
  await database.$executeRaw`
      WITH inserted AS (
        INSERT INTO "direct_messages" ("conversationId", "sequence", "senderId", "clientSendId", "body", "createdAt", "kind", "replyToSequence", "sendFingerprint")
        VALUES (${id}, ${sequence}, ${userId}, ${clientSendId}, ${body}, clock_timestamp() AT TIME ZONE 'UTC',
          ${options.kind ?? "TEXT"}::"MessagingMessageKind", ${options.replyToSequence ?? null}::integer, ${options.sendFingerprint ?? null})
        RETURNING "sequence", "createdAt"
      )
      UPDATE "direct_conversations" c SET "lastSequence" = inserted."sequence", "updatedAt" = GREATEST(c."updatedAt", inserted."createdAt")
      FROM inserted WHERE c."id" = ${id}
  `;
  if (options.attachmentIds?.length) {
    const linked = await database.$queryRaw<{ sizeBytes: number }[]>`
      UPDATE "messaging_attachments" SET "state" = 'LINKED', "sequence" = ${sequence}
      WHERE "id" IN (${Prisma.join(options.attachmentIds)}) AND "ownerUserId" = ${userId}
        AND "conversationId" = ${id} AND "state" = 'VERIFIED' AND "sequence" IS NULL
        AND "createdAt" > (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - interval '1 hour'
      RETURNING "sizeBytes"
    `;
    if (linked.length !== options.attachmentIds.length) throw new MessageError("An attachment is unavailable. Upload it again.", 409);
    if (linked.reduce((size, item) => size + item.sizeBytes, 0) > MESSAGE_ATTACHMENT_TOTAL_LIMIT) {
      throw new MessageError("Attachments may total up to 12 MiB per message.", 400);
    }
  }
  await recordMessagingChange(database, { conversationId: id, actorId: userId, kind: "MESSAGE", sequence, notify: options.kind !== "SYSTEM" });
}

export async function checkCanSend(database: MessagingDatabase, userId: string, access: ThreadAccess) {
  const peerId = peerIdFor(access, userId);
  if (!peerId) return;
  const participants = await lockParticipants(database, userId, peerId);
  if (!participants.some((user) => user.id === userId && user.isActive && user.firebaseUid)) throw notFound();
  if (!participants.some((user) => user.id === peerId && user.isActive && user.firebaseUid)) {
    throw new MessageError("This recipient is unavailable for new messages.", 409);
  }
}

export async function sendMessage(userId: string, id: string, clientSendId: string, body: string, options: {
  replyToSequence?: number; attachmentIds?: string[]; announcement?: boolean;
} = {}) {
  const attachmentIds = [...(options.attachmentIds ?? [])].sort();
  const sendFingerprint = messageFingerprint(["send", body, options.replyToSequence ?? null, options.announcement ?? false, attachmentIds]);
  return prisma.$transaction(async (transaction) => {
    const access = await lockThread(transaction, userId, id);
    const previous = await transaction.directMessage.findUnique({
      where: { conversationId_senderId_clientSendId: { conversationId: id, senderId: userId, clientSendId } },
      select: { sequence: true, body: true, replyToSequence: true, kind: true, sendFingerprint: true, attachments: { select: { id: true } } },
    });
    if (previous) {
      const matching = previous.sendFingerprint ? previous.sendFingerprint === sendFingerprint :
        previous.body === body && previous.replyToSequence === (options.replyToSequence ?? null) &&
        JSON.stringify(previous.attachments.map(({ id }) => id).sort()) === JSON.stringify(attachmentIds) &&
        (previous.kind === "ANNOUNCEMENT") === (options.announcement ?? false);
      if (!matching) {
        throw new MessageError("This send identifier belongs to another message.", 409);
      }
      const [message] = await selectMessages(transaction, userId, id, Prisma.sql`AND d."sequence" = ${previous.sequence}`);
      if (!message) throw notFound();
      return message;
    }
    await checkCanSend(transaction, userId, access);
    if (options.announcement && (access.firstUserId !== null || !access.isStaff || access.ownerUserId !== userId)) {
      throw new MessageError("Only the group owner can send announcements.", 403);
    }
    if (options.replyToSequence !== undefined) {
      const [original] = await selectMessages(transaction, userId, id, Prisma.sql`AND d."sequence" = ${options.replyToSequence} AND d."withdrawnAt" IS NULL`);
      if (!original) throw new MessageError("The original message is unavailable.", 404);
    }
    await reserveRequest(transaction, userId, "send");
    const sequence = access.lastSequence + 1;
    await appendMessage(transaction, userId, id, sequence, clientSendId, body, { ...options, sendFingerprint, kind: options.announcement ? "ANNOUNCEMENT" : "TEXT" });
    const [message] = await selectMessages(transaction, userId, id, Prisma.sql`AND d."sequence" = ${sequence}`);
    if (!message) throw notFound();
    return message;
  });
}

export function messageFingerprint(values: unknown[]) {
  return createHash("sha256").update(JSON.stringify(values)).digest("hex");
}

export async function markConversationRead(userId: string, id: string, sequence: number) {
  return prisma.$transaction(async (transaction) => {
    const access = await lockThread(transaction, userId, id);
    if (sequence < access.joinedSequence || sequence > access.lastSequence) throw notFound();
    const [row] = await transaction.$queryRaw<{ sequence: number }[]>`
      SELECT d."sequence" FROM "direct_messages" d
      WHERE d."conversationId" = ${id} AND d."sequence" = ${sequence} AND NOT EXISTS (
        SELECT 1 FROM "messaging_hidden_messages" h WHERE h."conversationId" = d."conversationId" AND h."sequence" = d."sequence"
          AND h."userId" = ${userId}
      )
    `;
    if (!row) throw notFound();
    if (sequence > access.readSequence) {
      if (access.firstUserId !== null) {
        await transaction.directConversation.update({ where: { id }, data: access.firstUserId === userId
          ? { firstReadSequence: sequence } : { secondReadSequence: sequence } });
      } else {
        await transaction.messagingMembership.update({
          where: { conversationId_userId: { conversationId: id, userId } }, data: { readSequence: sequence },
        });
      }
    }
    const cleared = await transaction.messagingPreference.updateMany({
      where: { conversationId: id, userId, manualUnread: true }, data: { manualUnread: false },
    });
    const seen = await transaction.messagingChange.updateMany({
      where: { conversationId: id, userId, notify: true, seenAt: null, sequence: { lte: sequence } }, data: { seenAt: new Date() },
    });
    if (sequence > access.readSequence || cleared.count || seen.count) {
      await recordMessagingChange(transaction, { conversationId: id, actorId: userId, kind: "READ", sequence,
        personal: access.firstUserId === null || sequence <= access.readSequence });
    }
  });
}
