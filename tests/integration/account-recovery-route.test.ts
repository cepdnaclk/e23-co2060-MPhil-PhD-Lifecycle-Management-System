import { beforeEach, describe, expect, it, vi } from "vitest";

const { after, reserve, deliver, origin } = vi.hoisted(() => ({
  after: vi.fn(), reserve: vi.fn(), deliver: vi.fn(), origin: vi.fn(),
}));
vi.mock("next/server", async (load) => ({ ...await load<typeof import("next/server")>(), after }));
vi.mock("@/lib/account/recovery", () => ({
  deliverPasswordRecovery: deliver, reservePasswordRecovery: reserve, passwordRecoveryOrigin: origin,
}));

import { POST } from "@/app/api/auth/recovery/route";
import { AccountError } from "@/lib/account/service";

function recovery(email: string, requestOrigin = "https://example.test") {
  return new Request("https://example.test/api/auth/recovery", {
    method: "POST", headers: { Origin: requestOrigin, "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
}

describe("password recovery request", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    origin.mockReturnValue("https://example.test");
  });

  it("returns the same response before determining account eligibility and hides delivery failures", async () => {
    const action = await POST(recovery("  Student@Example.test  "));
    const unknown = await POST(recovery("unprovisioned@example.test"));
    expect(action.status).toBe(202);
    expect(unknown.status).toBe(202);
    expect(await action.json()).toEqual(await unknown.json());
    expect(reserve).toHaveBeenCalledWith(expect.any(Request), "student@example.test");
    expect(deliver).not.toHaveBeenCalled();
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    deliver.mockRejectedValue(new Error("sensitive provider diagnostics"));
    try {
      await after.mock.calls[0][0]();
      expect(warning).toHaveBeenCalledWith("Account recovery could not be processed.");
    } finally {
      warning.mockRestore();
    }
  });

  it("rejects invalid, cross-origin, throttled, and unavailable requests before scheduling delivery", async () => {
    expect((await POST(recovery("alex@example.test", "https://another.example"))).status).toBe(403);
    expect((await POST(recovery("invalid"))).status).toBe(400);
    reserve.mockRejectedValueOnce(new AccountError("Try later.", 429));
    expect((await POST(recovery("alex@example.test"))).status).toBe(429);
    origin.mockReturnValueOnce(null);
    expect((await POST(recovery("alex@example.test"))).status).toBe(503);
    expect(after).not.toHaveBeenCalled();
  });
});
