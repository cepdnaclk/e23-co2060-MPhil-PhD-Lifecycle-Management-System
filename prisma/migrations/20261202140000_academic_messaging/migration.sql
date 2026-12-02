BEGIN;

-- CreateEnum
CREATE TYPE "MessagingGroupScope" AS ENUM ('SUPERVISION', 'COHORT', 'COMMITTEE');

-- CreateEnum
CREATE TYPE "MessagingMessageKind" AS ENUM ('TEXT', 'SYSTEM', 'FORWARDED', 'ANNOUNCEMENT');

-- CreateEnum
CREATE TYPE "MessagingChangeKind" AS ENUM ('MESSAGE', 'READ', 'REACTION', 'MEMBERSHIP', 'PREFERENCE', 'HIDDEN');

-- CreateEnum
CREATE TYPE "MessagingAttachmentState" AS ENUM ('STAGED', 'VERIFIED', 'LINKED', 'RETIRED');

-- AlterTable
ALTER TABLE "direct_conversations" ALTER COLUMN "firstUserId" DROP NOT NULL,
ALTER COLUMN "secondUserId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "direct_messages" ADD COLUMN     "editedAt" TIMESTAMP(3),
ADD COLUMN     "kind" "MessagingMessageKind" NOT NULL DEFAULT 'TEXT',
ADD COLUMN     "replyToSequence" INTEGER,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "withdrawnAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "messaging_groups" (
    "conversationId" TEXT NOT NULL,
    "ownerUserId" TEXT,
    "supervisorUserId" TEXT,
    "scope" "MessagingGroupScope" NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "imageId" TEXT,

    CONSTRAINT "messaging_groups_pkey" PRIMARY KEY ("conversationId")
);

-- CreateTable
CREATE TABLE "messaging_memberships" (
    "conversationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "joinedSequence" INTEGER NOT NULL DEFAULT 0,
    "readSequence" INTEGER NOT NULL DEFAULT 0,
    "canManage" BOOLEAN NOT NULL DEFAULT false,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "messaging_memberships_pkey" PRIMARY KEY ("conversationId","userId")
);

-- CreateTable
CREATE TABLE "messaging_preferences" (
    "conversationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "pinnedAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),
    "muted" BOOLEAN NOT NULL DEFAULT false,
    "manualUnread" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "messaging_preferences_pkey" PRIMARY KEY ("conversationId","userId")
);

-- CreateTable
CREATE TABLE "messaging_reactions" (
    "conversationId" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "userId" TEXT NOT NULL,
    "emoji" TEXT NOT NULL,

    CONSTRAINT "messaging_reactions_pkey" PRIMARY KEY ("conversationId","sequence","userId")
);

-- CreateTable
CREATE TABLE "messaging_hidden_messages" (
    "conversationId" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "messaging_hidden_messages_pkey" PRIMARY KEY ("conversationId","sequence","userId")
);

-- CreateTable
CREATE TABLE "messaging_feeds" (
    "userId" TEXT NOT NULL,
    "revision" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "messaging_feeds_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "messaging_changes" (
    "userId" TEXT NOT NULL,
    "revision" BIGINT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "sequence" INTEGER,
    "kind" "MessagingChangeKind" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notify" BOOLEAN NOT NULL DEFAULT false,
    "seenAt" TIMESTAMP(3),

    CONSTRAINT "messaging_changes_pkey" PRIMARY KEY ("userId","revision")
);

-- CreateTable
CREATE TABLE "messaging_attachments" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "ownerUserId" TEXT,
    "sequence" INTEGER,
    "objectKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" TEXT,
    "state" "MessagingAttachmentState" NOT NULL DEFAULT 'STAGED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "messaging_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "messaging_groups_imageId_key" ON "messaging_groups"("imageId");

-- CreateIndex
CREATE INDEX "messaging_groups_ownerUserId_idx" ON "messaging_groups"("ownerUserId");

-- CreateIndex
CREATE INDEX "messaging_groups_supervisorUserId_idx" ON "messaging_groups"("supervisorUserId");

-- CreateIndex
CREATE INDEX "messaging_memberships_userId_endedAt_conversationId_idx" ON "messaging_memberships"("userId", "endedAt", "conversationId");

-- CreateIndex
CREATE INDEX "messaging_preferences_userId_archivedAt_pinnedAt_idx" ON "messaging_preferences"("userId", "archivedAt", "pinnedAt");

-- CreateIndex
CREATE INDEX "messaging_reactions_userId_idx" ON "messaging_reactions"("userId");

-- CreateIndex
CREATE INDEX "messaging_hidden_messages_userId_idx" ON "messaging_hidden_messages"("userId");

-- CreateIndex
CREATE INDEX "messaging_changes_conversationId_idx" ON "messaging_changes"("conversationId");

-- CreateIndex
CREATE INDEX "messaging_changes_userId_notify_seenAt_revision_idx" ON "messaging_changes"("userId", "notify", "seenAt", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "messaging_attachments_objectKey_key" ON "messaging_attachments"("objectKey");

-- CreateIndex
CREATE INDEX "messaging_attachments_conversationId_sequence_idx" ON "messaging_attachments"("conversationId", "sequence");

-- CreateIndex
CREATE INDEX "messaging_attachments_ownerUserId_idx" ON "messaging_attachments"("ownerUserId");

-- CreateIndex
CREATE INDEX "messaging_attachments_state_createdAt_idx" ON "messaging_attachments"("state", "createdAt");

-- CreateIndex
CREATE INDEX "direct_messages_conversationId_replyToSequence_idx" ON "direct_messages"("conversationId", "replyToSequence");

-- AddForeignKey
ALTER TABLE "direct_messages" ADD CONSTRAINT "direct_messages_conversationId_replyToSequence_fkey" FOREIGN KEY ("conversationId", "replyToSequence") REFERENCES "direct_messages"("conversationId", "sequence") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "messaging_groups" ADD CONSTRAINT "messaging_groups_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "direct_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messaging_groups" ADD CONSTRAINT "messaging_groups_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messaging_groups" ADD CONSTRAINT "messaging_groups_supervisorUserId_fkey" FOREIGN KEY ("supervisorUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messaging_groups" ADD CONSTRAINT "messaging_groups_imageId_fkey" FOREIGN KEY ("imageId") REFERENCES "messaging_attachments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messaging_memberships" ADD CONSTRAINT "messaging_memberships_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "direct_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messaging_memberships" ADD CONSTRAINT "messaging_memberships_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messaging_preferences" ADD CONSTRAINT "messaging_preferences_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "direct_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messaging_preferences" ADD CONSTRAINT "messaging_preferences_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messaging_reactions" ADD CONSTRAINT "messaging_reactions_conversationId_sequence_fkey" FOREIGN KEY ("conversationId", "sequence") REFERENCES "direct_messages"("conversationId", "sequence") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messaging_reactions" ADD CONSTRAINT "messaging_reactions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messaging_hidden_messages" ADD CONSTRAINT "messaging_hidden_messages_conversationId_sequence_fkey" FOREIGN KEY ("conversationId", "sequence") REFERENCES "direct_messages"("conversationId", "sequence") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messaging_hidden_messages" ADD CONSTRAINT "messaging_hidden_messages_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messaging_feeds" ADD CONSTRAINT "messaging_feeds_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messaging_changes" ADD CONSTRAINT "messaging_changes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messaging_changes" ADD CONSTRAINT "messaging_changes_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "direct_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messaging_attachments" ADD CONSTRAINT "messaging_attachments_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "direct_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messaging_attachments" ADD CONSTRAINT "messaging_attachments_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messaging_attachments" ADD CONSTRAINT "messaging_attachments_conversationId_sequence_fkey" FOREIGN KEY ("conversationId", "sequence") REFERENCES "direct_messages"("conversationId", "sequence") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "direct_conversations" ADD CONSTRAINT "messaging_pair_shape_check"
  CHECK (("firstUserId" IS NULL) = ("secondUserId" IS NULL));
ALTER TABLE "messaging_memberships" ADD CONSTRAINT "messaging_member_sequence_check"
  CHECK ("joinedSequence" >= 0 AND "readSequence" >= "joinedSequence");

-- The existing direct pair remains the writer for direct read markers during rollout.
CREATE FUNCTION "sync_direct_messaging_memberships"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."firstUserId" IS NOT NULL THEN
    INSERT INTO "messaging_memberships" ("conversationId", "userId", "readSequence")
    VALUES (NEW."id", NEW."firstUserId", NEW."firstReadSequence"),
      (NEW."id", NEW."secondUserId", NEW."secondReadSequence")
    ON CONFLICT ("conversationId", "userId") DO UPDATE
      SET "readSequence" = GREATEST("messaging_memberships"."readSequence", EXCLUDED."readSequence");
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "sync_direct_messaging_memberships"
AFTER INSERT OR UPDATE OF "firstReadSequence", "secondReadSequence" ON "direct_conversations"
FOR EACH ROW EXECUTE FUNCTION "sync_direct_messaging_memberships"();

INSERT INTO "messaging_memberships" ("conversationId", "userId", "readSequence")
SELECT "id", "firstUserId", "firstReadSequence" FROM "direct_conversations" WHERE "firstUserId" IS NOT NULL
UNION ALL
SELECT "id", "secondUserId", "secondReadSequence" FROM "direct_conversations" WHERE "secondUserId" IS NOT NULL;

ALTER TABLE "messaging_groups" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "messaging_memberships" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "messaging_preferences" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "messaging_reactions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "messaging_hidden_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "messaging_feeds" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "messaging_changes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "messaging_attachments" ENABLE ROW LEVEL SECURITY;

COMMIT;

