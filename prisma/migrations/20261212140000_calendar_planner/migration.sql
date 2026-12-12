-- CreateEnum
CREATE TYPE "CalendarAudience" AS ENUM ('PRIVATE', 'INVITED', 'GROUP', 'ALL', 'ROLES', 'PROGRAMME', 'USERS');

-- CreateEnum
CREATE TYPE "CalendarRepeat" AS ENUM ('NONE', 'DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY');

-- CreateTable
CREATE TABLE "calendar_items" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "audience" "CalendarAudience" NOT NULL,
    "targets" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "groupId" TEXT,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "link" TEXT NOT NULL,
    "priority" TEXT NOT NULL,
    "cancelled" BOOLEAN NOT NULL DEFAULT false,
    "startsAt" TIMESTAMPTZ(3),
    "endsAt" TIMESTAMPTZ(3),
    "allDay" BOOLEAN NOT NULL,
    "zone" TEXT NOT NULL,
    "repeat" "CalendarRepeat" NOT NULL,
    "until" TEXT,
    "reminder" INTEGER,
    "nextFireAt" TIMESTAMPTZ(3),
    "subtasks" JSONB NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "calendar_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "calendar_progress" (
    "itemId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "checked" TEXT[] DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "calendar_progress_pkey" PRIMARY KEY ("itemId","day")
);

-- CreateTable
CREATE TABLE "calendar_watches" (
    "userId" TEXT NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "minutes" INTEGER NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "calendar_watches_pkey" PRIMARY KEY ("userId","sourceKey")
);

-- CreateIndex
CREATE INDEX "calendar_items_ownerId_startsAt_idx" ON "calendar_items"("ownerId", "startsAt");

-- CreateIndex
CREATE INDEX "calendar_items_audience_startsAt_idx" ON "calendar_items"("audience", "startsAt");

-- CreateIndex
CREATE INDEX "calendar_items_groupId_startsAt_idx" ON "calendar_items"("groupId", "startsAt");

-- CreateIndex
CREATE INDEX "calendar_items_nextFireAt_idx" ON "calendar_items"("nextFireAt");

-- CreateIndex
CREATE INDEX "calendar_items_targets_idx" ON "calendar_items" USING GIN ("targets");

-- CreateIndex
CREATE UNIQUE INDEX "calendar_items_ownerId_requestId_key" ON "calendar_items"("ownerId", "requestId");

-- CreateIndex
CREATE INDEX "calendar_watches_startsAt_idx" ON "calendar_watches"("startsAt");

-- AddForeignKey
ALTER TABLE "calendar_items" ADD CONSTRAINT "calendar_items_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendar_items" ADD CONSTRAINT "calendar_items_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "messaging_groups"("conversationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendar_progress" ADD CONSTRAINT "calendar_progress_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "calendar_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendar_watches" ADD CONSTRAINT "calendar_watches_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "calendar_items"
    ADD CONSTRAINT "calendar_schedule" CHECK (
        ("startsAt" IS NOT NULL AND "endsAt" IS NOT NULL AND "endsAt" >= "startsAt")
        OR ("startsAt" IS NULL AND "endsAt" IS NULL AND "category" = 'Task' AND "repeat" = 'NONE' AND "reminder" IS NULL)
    ),
    ADD CONSTRAINT "calendar_scope" CHECK (
        ("audience" = 'GROUP') = ("groupId" IS NOT NULL)
        AND ("category" <> 'Task' OR "audience" = 'PRIVATE')
        AND ("audience" IN ('USERS','PROGRAMME','ROLES','INVITED')) = (cardinality("targets") > 0)
    ),
    ADD CONSTRAINT "calendar_minutes" CHECK ("reminder" BETWEEN 0 AND 525600);
ALTER TABLE "calendar_watches" ADD CONSTRAINT "watch_minutes" CHECK ("minutes" BETWEEN 0 AND 525600);

ALTER TABLE "calendar_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "calendar_progress" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "calendar_watches" ENABLE ROW LEVEL SECURITY;
