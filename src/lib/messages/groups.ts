import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma/client";
import type { AuthenticatedUserContext } from "@/types/auth";
import { activeMember, groupEligibility, lockThread, membershipJoin, MessageError, notFound, requireThread, utcNow, type MessagingDatabase } from "./access";
import { recordMessagingChange } from "./changes";
import type { GroupScope, MessageRecipient } from "./contract";
import { appendMessage, conversationIdentity, escapeLike, reserveRequest } from "./service";

const GROUP_LIMIT = 50;
type GroupContext = { scope: GroupScope; supervisorUserId: string | null };
type Candidate = MessageRecipient & { scopeAssignmentId: string | null };
type GroupAction =
  | { action: "details"; name: string; description: string | null; imageId?: string | null }
  | { action: "add" | "remove" | "transfer"; userId: string }
  | { action: "manager"; userId: string; enabled: boolean }
  | { action: "leave" };

function deriveGroupContext(actor: AuthenticatedUserContext, scope: GroupScope): GroupContext {
  const permitted = scope === "SUPERVISION" ? actor.role === "SUPERVISOR" : ["ADMINISTRATOR", "HOD"].includes(actor.role);
  if (!permitted) throw new MessageError("Your role cannot create this group type.", 403);
  return { scope, supervisorUserId: scope === "SUPERVISION" ? actor.userId : null };
}

function eligibleCandidates(database: MessagingDatabase, group: GroupContext, filter: Prisma.Sql, limit: number) {
  return database.$queryRaw<Candidate[]>`
    SELECT viewer."id", viewer."displayName", viewer."role", CASE WHEN g."scope" = 'SUPERVISION' AND viewer."role" = 'STUDENT' THEN (
      SELECT sa."id" FROM "students" s JOIN "supervisor_assignments" sa ON s."id" = sa."studentId"
      WHERE s."userId" = viewer."id" AND NOT s."isArchived" AND sa."supervisorUserId" = g."supervisorUserId"
        AND sa."effectiveFrom" <= ${utcNow} AND (sa."effectiveTo" IS NULL OR sa."effectiveTo" > ${utcNow})
      ORDER BY sa."effectiveFrom" DESC, sa."id" LIMIT 1
    ) END AS "scopeAssignmentId"
    FROM "users" viewer
    CROSS JOIN (SELECT ${group.scope}::"MessagingGroupScope" AS "scope", ${group.supervisorUserId}::text AS "supervisorUserId") g
    WHERE viewer."isActive" AND viewer."firebaseUid" IS NOT NULL AND ${groupEligibility} ${filter}
    ORDER BY lower(viewer."displayName"), viewer."id" LIMIT ${limit}
  `;
}

export async function findGroupCandidates(actor: AuthenticatedUserContext, scope: GroupScope, name?: string, id?: string) {
  let context: GroupContext;
  if (id) {
    const access = await requireThread(prisma, actor.userId, id);
    const group = await prisma.messagingGroup.findUnique({ where: { conversationId: id } });
    if (!group || !access.isStaff || !(access.ownerUserId === actor.userId || access.canManage)) throw notFound();
    context = group;
  } else {
    context = deriveGroupContext(actor, scope);
  }
  await reserveRequest(prisma, actor.userId, "search");
  const search = name ? Prisma.sql`AND viewer."displayName" ILIKE ${`%${escapeLike(name)}%`}` : Prisma.empty;
  const members = await eligibleCandidates(prisma, context, Prisma.sql`AND viewer."id" <> ${actor.userId}
    ${search} AND NOT EXISTS (
      SELECT 1 FROM "messaging_memberships" enrolled
      WHERE enrolled."conversationId" = ${id ?? null} AND enrolled."userId" = viewer."id" AND enrolled."endedAt" IS NULL
        AND (g."scope" <> 'SUPERVISION' OR viewer."role" <> 'STUDENT' OR EXISTS (
          SELECT 1 FROM "supervisor_assignments" sa WHERE sa."id" = enrolled."scopeAssignmentId"
          AND sa."effectiveFrom" <= ${utcNow} AND (sa."effectiveTo" IS NULL OR sa."effectiveTo" > ${utcNow})
        ))
    )`, 10);
  return members.map(({ id: memberId, displayName, role }) => ({ id: memberId, displayName, role }));
}

export async function createGroup(actor: AuthenticatedUserContext, input: {
  name: string; description?: string; scope: GroupScope; memberIds: string[];
}) {
  const group: GroupContext = deriveGroupContext(actor, input.scope);
  const ids = [...new Set([actor.userId, ...input.memberIds])];
  if (ids.length < 2 || ids.length > GROUP_LIMIT) throw new MessageError("Choose between 2 and 50 group members.", 400);
  const id = await prisma.$transaction(async (transaction) => {
    await reserveRequest(transaction, actor.userId, "start");
    const members = await eligibleCandidates(transaction, group, Prisma.sql`AND viewer."id" IN (${Prisma.join(ids)})`, GROUP_LIMIT);
    if (members.length !== ids.length) throw new MessageError("One or more selected accounts are unavailable for this group.", 400);
    const { id: conversationId } = await transaction.directConversation.create({ data: { group: { create: {
      ownerUserId: actor.userId, ...group, name: input.name, description: input.description,
    } }, memberships: { createMany: { data: members.map((member) => ({ userId: member.id, scopeAssignmentId: member.scopeAssignmentId })) } } }, select: { id: true } });
    await appendMessage(transaction, actor.userId, conversationId, 1, randomUUID(), "Group created.", { kind: "SYSTEM" });
    await recordMessagingChange(transaction, { actorId: actor.userId, conversationId, sequence: 1, kind: "MEMBERSHIP", notify: true });
    return conversationId;
  });
  return conversationIdentity(actor.userId, id, await requireThread(prisma, actor.userId, id));
}

export async function groupDetails(userId: string, id: string) {
  const access = await requireThread(prisma, userId, id);
  const { group } = await conversationIdentity(userId, id, access);
  if (!group) throw notFound();
  const members = await prisma.$queryRaw<(MessageRecipient & { canManage: boolean })[]>`
    SELECT viewer."id", viewer."displayName", viewer."role", (m."canManage" AND viewer."role" <> 'STUDENT') AS "canManage"
    FROM "direct_conversations" c JOIN "messaging_memberships" m ON c."id" = m."conversationId"
    JOIN "users" viewer ON viewer."id" = m."userId" JOIN "messaging_groups" g ON g."conversationId" = c."id"
    WHERE c."id" = ${id} AND ${activeMember} ORDER BY lower(viewer."displayName"), viewer."id" LIMIT ${GROUP_LIMIT}
  `;
  return { group, members };
}

export async function changeGroup(actor: AuthenticatedUserContext, id: string, input: GroupAction) {
  await prisma.$transaction(async (transaction) => {
    const access = await lockThread(transaction, actor.userId, id);
    const group = await transaction.messagingGroup.findUnique({ where: { conversationId: id } });
    if (!group) throw notFound();
    const actorIsOwner = group.ownerUserId === actor.userId && actor.role !== "STUDENT";
    const activeOwner = group.ownerUserId && (await transaction.$queryRaw<{ id: string }[]>`
      SELECT viewer."id" FROM "direct_conversations" c ${membershipJoin(group.ownerUserId)}
      WHERE c."id" = ${id} AND viewer."role" <> 'STUDENT' AND ${activeMember}
    `).length > 0;
    const recovery = input.action === "transfer" && input.userId === actor.userId && !activeOwner && access.canManage;
    if (input.action !== "leave" && !(actorIsOwner || (activeOwner && access.canManage) || recovery)) {
      throw new MessageError("Group management permissions are required.", 403);
    }
    if ((input.action === "manager" || input.action === "transfer") && !(actorIsOwner || recovery)) {
      throw new MessageError("Only the group owner can change management permissions.", 403);
    }
    await reserveRequest(transaction, actor.userId, "manage");
    const sequence = access.lastSequence + 1;
    let activity: string;
    let removedUserId: string | undefined;
    let addedUserId: string | undefined;

    if (input.action === "details") {
      if (input.imageId) {
        const linked = await transaction.messagingAttachment.updateMany({
          where: { id: input.imageId, conversationId: id, ownerUserId: actor.userId, state: "VERIFIED", mimeType: { startsWith: "image/" },
            createdAt: { gt: new Date(Date.now() - 60 * 60_000) } },
          data: { state: "LINKED" },
        });
        if (!linked.count) throw new MessageError("The group image is unavailable.", 409);
      }
      await transaction.messagingGroup.update({ where: { conversationId: id }, data: { name: input.name, description: input.description, imageId: input.imageId } });
      if (group.imageId && input.imageId !== undefined && input.imageId !== group.imageId) {
        await transaction.messagingAttachment.update({ where: { id: group.imageId }, data: { state: "RETIRED" } });
      }
      activity = "Group details updated.";
    } else if (input.action === "add") {
      const [member] = await eligibleCandidates(transaction, group, Prisma.sql`AND viewer."id" = ${input.userId}`, 1);
      if (!member) throw new MessageError("This account is unavailable for the group.", 400);
      const key = { conversationId: id, userId: member.id };
      const prior = await transaction.messagingMembership.findUnique({ where: { conversationId_userId: key } });
      if (prior && !prior.endedAt && prior.scopeAssignmentId === member.scopeAssignmentId) return;
      if ((!prior || prior.endedAt) && await transaction.messagingMembership.count({ where: { conversationId: id, endedAt: null } }) >= GROUP_LIMIT) {
        throw new MessageError("This group has reached its member limit.", 409);
      }
      const data = { joinedSequence: sequence, readSequence: sequence, endedAt: null, canManage: false, scopeAssignmentId: member.scopeAssignmentId };
      await transaction.messagingMembership.upsert({ where: { conversationId_userId: key }, create: { ...key, ...data }, update: data });
      activity = `${member.displayName} joined the group.`;
      addedUserId = member.id;
    } else if (input.action === "leave" || input.action === "remove") {
      removedUserId = input.action === "leave" ? actor.userId : input.userId;
      const member = await transaction.messagingMembership.findUnique({
        where: { conversationId_userId: { conversationId: id, userId: removedUserId } },
        select: { endedAt: true, user: { select: { displayName: true } } },
      });
      if (!member || member.endedAt) throw notFound();
      if (removedUserId === group.ownerUserId) {
        if (input.action !== "leave" || await transaction.messagingMembership.count({ where: { conversationId: id, endedAt: null } }) > 1) {
          throw new MessageError("Transfer group ownership before removing the owner.", 409);
        }
        await transaction.messagingGroup.update({ where: { conversationId: id }, data: { ownerUserId: null } });
      }
      await transaction.messagingMembership.update({ where: { conversationId_userId: { conversationId: id, userId: removedUserId } }, data: { endedAt: new Date(), canManage: false } });
      await transaction.messagingChange.updateMany({ where: { conversationId: id, userId: removedUserId, seenAt: null }, data: { seenAt: new Date() } });
      activity = `${member.user.displayName} left the group.`;
    } else if (input.action === "manager" || input.action === "transfer") {
      const member = await requireThread(transaction, input.userId, id);
      const target = await transaction.user.findUniqueOrThrow({ where: { id: input.userId }, select: { role: true, displayName: true } });
      if (target.role === "STUDENT" || (input.action === "transfer" && !member.canManage)) {
        throw new MessageError("Choose an eligible group manager.", 400);
      }
      if (input.action === "transfer") {
        await transaction.messagingGroup.update({ where: { conversationId: id }, data: { ownerUserId: input.userId } });
        activity = `${target.displayName} became the group owner.`;
      } else if (input.action === "manager") {
        await transaction.messagingMembership.update({ where: { conversationId_userId: { conversationId: id, userId: input.userId } }, data: { canManage: input.enabled } });
        activity = `Group management permissions for ${target.displayName} changed.`;
      } else {
        throw new MessageError("Unknown group action.", 400);
      }
    } else {
      throw new MessageError("Unknown group action.", 400);
    }

    await appendMessage(transaction, actor.userId, id, sequence, randomUUID(), activity, { kind: "SYSTEM" });
    await recordMessagingChange(transaction, { actorId: actor.userId, conversationId: id, sequence, kind: "MEMBERSHIP", removedUserId, notify: Boolean(addedUserId) });
  });
}
