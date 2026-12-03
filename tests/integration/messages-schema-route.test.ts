import { Prisma } from "@prisma/client";
import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";

import { GET } from "@/app/api/messages/unread/route";
import { hasUnreadMessages } from "@/lib/messages/service";

vi.mock("@/lib/firebase/with-auth", () => ({
  withAuth: (handler: (request: NextRequest, context: { auth: { userId: string } }) => Promise<Response>) =>
    (request: NextRequest) => handler(request, { auth: { userId: "fixture-user" } }),
}));
vi.mock("@/lib/messages/service", () => ({ hasUnreadMessages: vi.fn() }));

it("reports an unmigrated messaging schema as unavailable and recovers when the query succeeds", async () => {
  vi.mocked(hasUnreadMessages)
    .mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError("Missing relation", {
      code: "P2010",
      clientVersion: Prisma.prismaVersion.client,
      meta: { code: "42P01" },
    }))
    .mockResolvedValueOnce({ hasUnread: true });

  const request = new NextRequest("http://localhost/api/messages/unread");
  const context = { params: Promise.resolve({}) };
  const unavailable = await GET(request, context);
  expect(unavailable.status).toBe(503);
  expect(unavailable.headers.get("Cache-Control")).toBe("private, no-store");
  expect(await unavailable.json()).toEqual({ error: "Messaging is temporarily unavailable." });

  const recovered = await GET(request, context);
  expect(recovered.status).toBe(200);
  expect(await recovered.json()).toEqual({ hasUnread: true });
});
