CREATE TABLE "messaging_presence" (
    "userId" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "messaging_presence_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "messaging_presence_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

ALTER TABLE "messaging_presence" ENABLE ROW LEVEL SECURITY;
