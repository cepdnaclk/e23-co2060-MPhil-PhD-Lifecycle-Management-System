import { createHmac, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { reserveHelpCompletion } from "@/lib/help/quota";
import { prisma } from "@/lib/prisma/client";

vi.mock("server-only", () => ({}));

const databaseUrl = process.env.TEST_DATABASE_URL?.trim();
if (databaseUrl) {
  const url = new URL(databaseUrl);
  if (!/[-_](test|ci)$/.test(url.pathname) || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) {
    throw new Error("Help quota tests require a disposable local TEST_DATABASE_URL.");
  }
  process.env.DATABASE_URL = databaseUrl;
}

describe.skipIf(!databaseUrl)("persistent Help Assistant quota", () => {
  const secret = randomUUID();
  const user = randomUUID();
  const secondUser = randomUUID();
  const keyFor = (scope: string) => createHmac("sha256", secret).update(`help-assistant:${scope}`).digest("hex");
  const appKey = keyFor("app");
  const secondUserKey = keyFor(`user:${secondUser}`);

  beforeAll(() => vi.stubEnv("PUBLIC_RATE_LIMIT_SECRET", secret));
  afterAll(async () => {
    await prisma.publicRequestRateLimit.deleteMany({
      where: { keyHash: { in: [appKey, keyFor(`user:${user}`), secondUserKey] } },
    });
    await prisma.$disconnect();
    vi.unstubAllEnvs();
  });

  it("caps concurrent reservations and rolls back when the app limit is reached", async () => {
    const now = Math.floor(Date.now() / 3_600_000) * 3_600_000;
    const clock = vi.spyOn(Date, "now").mockReturnValue(now + 1_000);
    try {
      const results = await Promise.all(Array.from({ length: 12 }, () => reserveHelpCompletion(user)));
      expect(results.filter(Boolean)).toHaveLength(10);
      await prisma.publicRequestRateLimit.update({ where: { keyHash: appKey }, data: { requestCount: 200 } });
      expect(await reserveHelpCompletion(secondUser)).toBe(false);
      expect(await prisma.publicRequestRateLimit.findUnique({ where: { keyHash: secondUserKey } })).toBeNull();

      clock.mockReturnValue(now + 3_601_000);
      expect(await reserveHelpCompletion(user)).toBe(true);
      expect(await prisma.publicRequestRateLimit.findUnique({ where: { keyHash: appKey } }))
        .toMatchObject({ requestCount: 1, windowStart: new Date(now + 3_600_000) });
    } finally {
      clock.mockRestore();
    }
  });
});
