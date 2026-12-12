import { Prisma, type CalendarItem } from "@prisma/client";
import { activeMember, membershipJoin } from "@/lib/messages/access";
import type { Group, Viewer } from "./contract";
import { official } from "./contract";
import { CalendarError } from "./schemas";

// Same live recipient predicate for reads, invitations and the scheduled worker.
// i is the calendar item, viewer the recipient. No administrator override.
export const eligible = Prisma.sql`
  viewer."isActive" AND viewer."firebaseUid" IS NOT NULL AND (
    (i.audience IN ('PRIVATE','INVITED') AND i."ownerId" = viewer.id)
    OR (i.audience IN ('USERS','INVITED') AND i.targets @> ARRAY[viewer.id])
    OR i.audience = 'ALL'
    OR (i.audience = 'ROLES' AND i.targets @> ARRAY[viewer.role::text])
    OR (i.audience = 'PROGRAMME' AND viewer.role = 'STUDENT' AND EXISTS (
      SELECT 1 FROM students s WHERE s."userId" = viewer.id AND NOT s."isArchived"
        AND s."academicStatus" IN ('ACTIVE','UNDER_REVIEW') AND i.targets @> ARRAY[s."programType"::text]
    ))
    OR (i.audience = 'GROUP' AND EXISTS (
      SELECT 1 FROM direct_conversations c JOIN messaging_groups g ON g."conversationId" = c.id
        JOIN messaging_memberships m ON m."conversationId" = c.id AND m."userId" = viewer.id
      WHERE c.id = i."groupId" AND ${activeMember}
    ))
  )`;

export function groupsFor(db: Prisma.TransactionClient, userId: string) {
  return db.$queryRaw<Group[]>`
    SELECT c.id, g.name, (viewer.role <> 'STUDENT' AND (m."canManage" OR g."ownerUserId" = viewer.id)) IS TRUE AS manage
    FROM direct_conversations c ${membershipJoin(userId)}
    WHERE g."conversationId" IS NOT NULL AND ${activeMember} ORDER BY g.name`;
}

export function editable(item: CalendarItem, viewer: Viewer, groups: Group[]) {
  if (item.audience === "GROUP") return groups.some((group) => group.id === item.groupId && group.manage);
  return item.ownerId === viewer.userId && (!official(item.audience) || viewer.role === "ADMINISTRATOR");
}

export async function authorizeAudience(db: Prisma.TransactionClient, viewer: Viewer, groups: Group[],
  input: Pick<CalendarItem, "audience" | "targets" | "groupId">) {
  if (official(input.audience) && viewer.role !== "ADMINISTRATOR") throw new CalendarError("Administrator access required.", 403);
  if (input.groupId && !groups.some((g) => g.id === input.groupId && g.manage)) throw new CalendarError("Group manager access required.", 403);
  if (["INVITED", "USERS"].includes(input.audience)) {
    const count = await db.user.count({ where: { id: { in: input.targets }, firebaseUid: { not: null }, isActive: true } });
    if (count !== input.targets.length || input.targets.includes(viewer.userId)) throw new CalendarError("Choose available recipients.");
  }
}
