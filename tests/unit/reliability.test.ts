import { Prisma } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma/client";
import { withSerializableRetry } from "@/lib/prisma/transactions";
import { verifyIdentity } from "@/lib/firebase/verification";
import { redactEvent } from "@/lib/monitoring/redact-event";
import { GET as ready } from "@/app/api/health/ready/route";
import { GET as live } from "@/app/api/health/live/route";
import { GET as directory } from "@/app/api/public/supervisors/route";

vi.mock("@/lib/prisma/client", () => ({
  prisma: { $transaction: vi.fn(), $queryRaw: vi.fn(), supervisor: { findMany: vi.fn() } },
}));

afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

describe("failure boundaries", () => {
  it("retries a rolled-back serialization conflict and stops on a unique violation", async () => {
    const error = (code: string) => new Prisma.PrismaClientKnownRequestError("conflict", { code, clientVersion: "5" });
    const tx = vi.mocked(prisma.$transaction);
    tx.mockRejectedValueOnce(error("P2034")).mockResolvedValueOnce(1);
    await expect(withSerializableRetry(async () => 1)).resolves.toBe(1);
    expect(tx).toHaveBeenCalledTimes(2);
    tx.mockRejectedValueOnce(error("P2002"));
    await expect(withSerializableRetry(async () => 1)).rejects.toMatchObject({ code: "P2002" });
    expect(tx).toHaveBeenCalledTimes(3);
  });

  it("bounds a stalled identity read without granting access", async () => {
    vi.useFakeTimers();
    const operation = vi.fn(() => new Promise<never>(() => {}));
    const result = expect(verifyIdentity(operation)).rejects.toMatchObject({ dependency: "auth" });
    await vi.advanceTimersByTimeAsync(8000);
    await result;
    expect(operation).toHaveBeenCalledOnce();
  });

  it("keeps liveness independent, bounds readiness and recovers without accumulating queries", async () => {
    vi.useFakeTimers();
    let release!: () => void;
    vi.mocked(prisma.$queryRaw).mockReturnValueOnce(new Promise<void>(resolve => { release = resolve; }) as never)
      .mockResolvedValueOnce([]);
    const first = ready();
    const second = ready();
    await vi.advanceTimersByTimeAsync(1500);
    expect((await first).status).toBe(503);
    expect((await second).status).toBe(503);
    expect(live().status).toBe(200);
    expect(prisma.$queryRaw).toHaveBeenCalledOnce();
    release();
    await vi.advanceTimersByTimeAsync(1001);
    const recovered = await ready();
    expect(recovered.status).toBe(200);
    expect(recovered.headers.get("cache-control")).toBe("no-store");
  });

  it("shares only overlapping public reads and discards failures", async () => {
    const query = vi.mocked(prisma.supervisor.findMany);
    query.mockRejectedValueOnce(new Error("synthetic DNS failure")).mockResolvedValueOnce([]);
    const responses = await Promise.all([directory(), directory()]);
    expect(responses.map(r => r.status)).toEqual([503, 503]);
    expect(query).toHaveBeenCalledOnce();
    expect(query).toHaveBeenCalledWith(expect.objectContaining({
      where: { user: { isActive: true, role: "SUPERVISOR" } },
    }));
    expect(await (await directory()).json()).toEqual({ supervisors: [] });
    expect(query).toHaveBeenCalledTimes(2);
  });

  it("removes signed links, identifiers and academic metadata from error reports", () => {
    const secret = "synthetic-private-text";
    const result = redactEvent({
      type: undefined, exception: { values: [{ type: "Error", value: secret }] },
      user: { id: secret }, request: { url: secret, data: secret, headers: { Authorization: secret } },
      contexts: { request: { data: secret } }, breadcrumbs: [{ message: secret }], extra: { email: secret },
    });
    expect(JSON.stringify(result)).not.toContain(secret);
    expect(result.exception.values[0].type).toBe("Error");
  });
});
