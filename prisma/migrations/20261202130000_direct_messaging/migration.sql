CREATE TABLE "direct_conversations" (
    "id" TEXT NOT NULL,
    "firstUserId" TEXT NOT NULL,
    "secondUserId" TEXT NOT NULL,
    "firstReadSequence" INTEGER NOT NULL DEFAULT 0,
    "secondReadSequence" INTEGER NOT NULL DEFAULT 0,
    "lastSequence" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "direct_conversations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "direct_conversations_ordered_pair_check" CHECK ("firstUserId" COLLATE "C" < "secondUserId" COLLATE "C"),
    CONSTRAINT "direct_conversations_read_sequence_check" CHECK (
        "firstReadSequence" BETWEEN 0 AND "lastSequence" AND
        "secondReadSequence" BETWEEN 0 AND "lastSequence"
    ),
    CONSTRAINT "direct_conversations_firstUserId_fkey" FOREIGN KEY ("firstUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "direct_conversations_secondUserId_fkey" FOREIGN KEY ("secondUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "direct_messages" (
    "conversationId" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "senderId" TEXT NOT NULL,
    "clientSendId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "direct_messages_pkey" PRIMARY KEY ("conversationId", "sequence"),
    CONSTRAINT "direct_messages_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "direct_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "direct_messages_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "direct_conversations_firstUserId_secondUserId_key" ON "direct_conversations"("firstUserId", "secondUserId");
CREATE INDEX "direct_conversations_firstUserId_updatedAt_id_idx" ON "direct_conversations"("firstUserId", "updatedAt", "id");
CREATE INDEX "direct_conversations_secondUserId_updatedAt_id_idx" ON "direct_conversations"("secondUserId", "updatedAt", "id");
CREATE UNIQUE INDEX "direct_messages_conversationId_senderId_clientSendId_key" ON "direct_messages"("conversationId", "senderId", "clientSendId");
CREATE INDEX "direct_messages_conversationId_senderId_sequence_idx" ON "direct_messages"("conversationId", "senderId", "sequence");
CREATE INDEX "direct_messages_senderId_idx" ON "direct_messages"("senderId");

-- The server connection owns these tables or bypasses RLS. Public roles have no policies.
ALTER TABLE "direct_conversations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "direct_messages" ENABLE ROW LEVEL SECURITY;
