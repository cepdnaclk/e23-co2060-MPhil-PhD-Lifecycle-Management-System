CREATE TYPE "AccountTheme" AS ENUM ('LIGHT', 'DARK', 'SYSTEM');
CREATE TYPE "AccountMotion" AS ENUM ('ON', 'OFF', 'SYSTEM');
CREATE TYPE "AccountAvatarState" AS ENUM ('STAGED', 'ACTIVE', 'RETIRED');

CREATE TABLE "account_settings" (
    "userId" TEXT NOT NULL,
    "preferredName" TEXT,
    "theme" "AccountTheme",
    "motion" "AccountMotion",
    "landingPage" TEXT,
    "sidebarExpanded" BOOLEAN,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "account_settings_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "account_settings_userId_fkey" FOREIGN KEY ("userId")
        REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "account_avatars" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "state" "AccountAvatarState" NOT NULL DEFAULT 'STAGED',
    "byteSize" INTEGER NOT NULL CHECK ("byteSize" > 0),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "account_avatars_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "account_avatars_userId_fkey" FOREIGN KEY ("userId")
        REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "account_avatars_userId_state_idx" ON "account_avatars"("userId", "state");
CREATE INDEX "account_avatars_state_createdAt_idx" ON "account_avatars"("state", "createdAt");
CREATE UNIQUE INDEX "account_avatars_one_active_per_user"
    ON "account_avatars"("userId") WHERE "state" = 'ACTIVE';
