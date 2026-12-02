import { Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma/client";
import { activeMember, lockThread, membershipJoin, MessageError, notFound, requireThread, type ThreadAccess } from "./access";
import { recordMessagingChange } from "./changes";
import { appendMessage, checkCanSend, escapeLike, messageFingerprint, reserveRequest, selectMessages, visibleMessage } from "./service";

const EDIT_WINDOW_MS = 15 * 60_000;
type MessageAction = { action: "edit"; body: string; version: number } |
  { action: "withdraw" | "hide" } | { action: "react"; emoji: string | null };

export async function readOneMessage(userId: string, id: string, sequence: number) {
  const [message] = await selectMessages(prisma, userId, id, Prisma.sql`AND d."sequence" = ${sequence}`);
  if (!message) throw notFound();
  return message;
}

export async function changeMessage(userId: string, id: string, sequence: number, input: MessageAction) {
  return prisma.$transaction(async (transaction) => {
    const access = await lockThread(transaction, userId, id);
    const [message] = await selectMessages(transaction, userId, id, Prisma.sql`AND d."sequence" = ${sequence}`);
    if (!message) throw notFound();
    if (message.kind === "SYSTEM" && input.action !== "hide") throw new MessageError("Group activity cannot be changed.", 403);
    if (message.withdrawnAt && input.action !== "hide") throw new MessageError("This message was unsent.", 409);
    await reserveRequest(transaction, userId, "action");
    const key = { conversationId: id, sequence, userId };
    if (input.action === "hide") {
      await transaction.messagingHiddenMessage.upsert({ where: { conversationId_sequence_userId: key }, create: key, update: {} });
    } else if (input.action === "react") {
      if (input.emoji === null) await transaction.messagingReaction.deleteMany({ where: key });
      else await transaction.messagingReaction.upsert({ where: { conversationId_sequence_userId: key }, create: { ...key, emoji: input.emoji }, update: { emoji: input.emoji } });
    } else {
      if (message.senderId !== userId || Date.now() - new Date(message.createdAt).getTime() > EDIT_WINDOW_MS) {
        throw new MessageError("Only the author can change this message within 15 minutes.", 403);
      }
      await checkCanSend(transaction, userId, access);
      if (input.action === "edit") {
        if (message.version !== input.version) throw new MessageError("This message has changed. Reopen it before editing.", 409);
        await transaction.$executeRaw`
          UPDATE "direct_messages" SET "body" = ${input.body}, "editedAt" = clock_timestamp() AT TIME ZONE 'UTC', "version" = "version" + 1
          WHERE "conversationId" = ${id} AND "sequence" = ${sequence}
        `;
      } else {
        await transaction.directMessage.update({ where: { conversationId_sequence: { conversationId: id, sequence } },
          data: { withdrawnAt: new Date(), version: { increment: 1 } } });
      }
    }
    await recordMessagingChange(transaction, { actorId: userId, conversationId: id, sequence,
      kind: input.action === "react" ? "REACTION" : input.action === "hide" ? "HIDDEN" : "MESSAGE", personal: input.action === "hide" });
  });
}

export async function forwardMessage(userId: string, source: string, sequence: number, destination: string, clientSendId: string) {
  if (source === destination) throw new MessageError("Choose a different conversation.", 400);
  return prisma.$transaction(async (transaction) => {
    const access = new Map<string, ThreadAccess>();
    // Lock both threads in a consistent order for competing forwards.
    for (const id of [source, destination].sort()) access.set(id, await lockThread(transaction, userId, id));
    const sender = access.get(source)!;
    const target = access.get(destination)!;
    const sendFingerprint = messageFingerprint(["forward", source, sequence, destination]);
    const previous = await transaction.directMessage.findUnique({ where: { conversationId_senderId_clientSendId: {
      conversationId: destination, senderId: userId, clientSendId,
    } }, select: { sequence: true, kind: true, body: true, sendFingerprint: true } });
    if (previous?.sendFingerprint === sendFingerprint) return { conversationId: destination, sequence: previous.sequence };
    const [original] = await selectMessages(transaction, userId, source, Prisma.sql`AND d."sequence" = ${sequence}`);
    if (!original || sender.firstUserId === null || original.senderId !== userId || original.kind !== "TEXT" ||
      original.withdrawnAt || original.attachments?.length || !original.body) {
      throw new MessageError("Only your own active direct text can be forwarded.", 403);
    }
    await checkCanSend(transaction, userId, target);
    if (previous && (previous.sendFingerprint || previous.kind !== "FORWARDED" || previous.body !== original.body)) {
      throw new MessageError("This send identifier already belongs to a message.", 409);
    }
    const targetSequence = previous?.sequence ?? target.lastSequence + 1;
    if (!previous) {
      await reserveRequest(transaction, userId, "send");
      await appendMessage(transaction, userId, destination, targetSequence, clientSendId, original.body, { kind: "FORWARDED", sendFingerprint });
    }
    return { conversationId: destination, sequence: targetSequence };
  });
}

export async function searchMessages(userId: string, id: string, input: {
  query?: string; senderId?: string; before?: string; after?: string; cursor?: number; media?: "document" | "image" | "audio" | "link";
}) {
  await requireThread(prisma, userId, id);
  await reserveRequest(prisma, userId, "search");
  const media = input.media;
  const format = media === "document" ? Prisma.sql`a."mimeType" NOT LIKE 'image/%' AND a."mimeType" NOT LIKE 'audio/%'`
    : Prisma.sql`a."mimeType" LIKE ${`${media}/%`}`;
  const mediaFilter = !media ? Prisma.empty : media === "link" ? Prisma.sql`AND d."body" ~* 'https?://'` : Prisma.sql`AND EXISTS (
    SELECT 1 FROM "messaging_attachments" a WHERE a."conversationId" = d."conversationId" AND a."sequence" = d."sequence"
      AND a."state" = 'LINKED' AND ${format}
  )`;
  const filters = Prisma.sql`AND d."withdrawnAt" IS NULL
    ${input.query ? Prisma.sql`AND d."body" ILIKE ${`%${escapeLike(input.query)}%`}` : Prisma.empty}
    ${input.senderId ? Prisma.sql`AND d."senderId" = ${input.senderId}` : Prisma.empty}
    ${input.before ? Prisma.sql`AND d."createdAt" < ${input.before}::timestamp` : Prisma.empty}
    ${input.after ? Prisma.sql`AND d."createdAt" >= ${input.after}::timestamp` : Prisma.empty}
    ${input.cursor ? Prisma.sql`AND d."sequence" < ${input.cursor}` : Prisma.empty} ${mediaFilter}`;
  const results = await selectMessages(prisma, userId, id, filters, false, 21);
  const messages = results.slice(0, 20);
  return { messages, older: results.length > messages.length ? messages.at(-1)!.sequence : null };
}

export async function conversationWindow(userId: string, id: string, sequence: number) {
  await requireThread(prisma, userId, id);
  const [before, after] = await Promise.all([
    selectMessages(prisma, userId, id, Prisma.sql`AND d."sequence" < ${sequence}`, false, 16),
    selectMessages(prisma, userId, id, Prisma.sql`AND d."sequence" >= ${sequence}`, true, 16),
  ]);
  if (after[0]?.sequence !== sequence) throw notFound();
  const older = before.slice(0, 15).reverse();
  return { messages: [...older, ...after.slice(0, 15)], older: before.length > older.length ? older[0].sequence : null, more: after.length > 15 };
}

export async function updatePreferences(userId: string, id: string, preferences: {
  pinned?: boolean; archived?: boolean; muted?: boolean; manualUnread?: boolean;
}) {
  return prisma.$transaction(async (transaction) => {
    await lockThread(transaction, userId, id);
    await reserveRequest(transaction, userId, "action");
    const key = { conversationId: id, userId };
    const data = {
      muted: preferences.muted, manualUnread: preferences.manualUnread,
      pinnedAt: preferences.pinned === undefined ? undefined : preferences.pinned ? new Date() : null,
      archivedAt: preferences.archived === undefined ? undefined : preferences.archived ? new Date() : null,
    };
    await transaction.messagingPreference.upsert({ where: { conversationId_userId: key }, create: { ...key, ...data }, update: data });
    await recordMessagingChange(transaction, { actorId: userId, conversationId: id, kind: "PREFERENCE", personal: true });
  });
}

export async function messageNotices(userId: string) {
  return prisma.$queryRaw<{ revision: string; conversationId: string; kind: string; createdAt: Date }[]>`
    SELECT n."revision"::text, c."id" AS "conversationId", n."kind", n."createdAt"
    FROM "direct_conversations" c ${membershipJoin(userId)}
    JOIN "messaging_changes" n ON n."conversationId" = c."id" AND n."userId" = ${userId}
    LEFT JOIN "messaging_preferences" p ON p."conversationId" = c."id" AND p."userId" = ${userId}
    WHERE ${activeMember} AND n."notify" AND n."seenAt" IS NULL AND NOT COALESCE(p."muted", false)
      AND (n."sequence" IS NULL OR EXISTS (SELECT 1 FROM "direct_messages" d WHERE d."conversationId" = c."id"
        AND d."sequence" = n."sequence" AND d."withdrawnAt" IS NULL AND ${visibleMessage(userId)}))
    ORDER BY n."revision" DESC LIMIT 30
  `;
}
