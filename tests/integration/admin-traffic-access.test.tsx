import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/admin/monitoring/traffic/route";
import AdminMonitoringPage from "@/app/dashboard/admin/monitoring/page";
import { authenticateBearerRequest, AuthError, getCurrentUser } from "@/lib/firebase/auth";
import { readTrafficSnapshot } from "@/lib/monitoring/traffic-store";
import { APP_USER_ROLES, type AppUserRole } from "@/types/auth";
import { mapAppRoleToDashboardRole } from "@/types/dashboard";

vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [] }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => { throw new Error(`Redirect to ${url}`); },
}));

vi.mock("@/lib/firebase/auth", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/firebase/auth")>(),
  getCurrentUser: vi.fn(),
  authenticateBearerRequest: vi.fn(),
}));
vi.mock("@/lib/monitoring/traffic-store", () => ({ readTrafficSnapshot: vi.fn() }));
vi.mock("@/components/admin/traffic-monitoring-panel", () => ({
  TrafficMonitoringPanel: () => null,
}));

function auth(role: AppUserRole) {
  return { uid: "fixture", firebaseUid: "fixture", userId: "fixture-user", role };
}

function request(query = "") {
  return new NextRequest(`http://localhost/api/admin/monitoring/traffic${query}`);
}

describe("administrator traffic monitoring access", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(readTrafficSnapshot).mockResolvedValue({ state: "disabled" });
  });

  it("redirects anonymous callers and keeps the API responses private", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(null);
    vi.mocked(authenticateBearerRequest).mockRejectedValue(new AuthError("Unauthenticated.", 401));

    await expect(AdminMonitoringPage()).rejects.toThrow("Redirect to /login");
    const response = await GET(request());
    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(readTrafficSnapshot).not.toHaveBeenCalled();
  });

  it.each(APP_USER_ROLES.filter((role) => role !== "ADMINISTRATOR"))(
    "keeps page and metrics private for %s, even after an administrator read",
    async (role) => {
      vi.mocked(authenticateBearerRequest).mockImplementation(async (_, allowedRoles) => {
        if (!allowedRoles.includes(role)) throw new AuthError("Forbidden.", 403);
        return auth(role);
      });
      vi.mocked(authenticateBearerRequest).mockResolvedValueOnce(auth("ADMINISTRATOR"));
      expect((await GET(request())).status).toBe(200);

      vi.mocked(getCurrentUser).mockResolvedValue(auth(role));
      await expect(AdminMonitoringPage()).rejects.toThrow(`Redirect to /dashboard/${mapAppRoleToDashboardRole(role)}`);
      const response = await GET(request());
      expect(response.status).toBe(403);
      expect(response.headers.get("Cache-Control")).toBe("private, no-store");
      expect(readTrafficSnapshot).toHaveBeenCalledTimes(1);
    },
  );

  it("allows administrators, validates filters and hides source errors", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(auth("ADMINISTRATOR"));
    vi.mocked(authenticateBearerRequest).mockResolvedValue(auth("ADMINISTRATOR"));
    await expect(AdminMonitoringPage()).resolves.toBeTruthy();

    const invalid = await GET(request("?group=arbitrary-id"));
    expect(invalid.status).toBe(400);
    expect(invalid.headers.get("Cache-Control")).toBe("private, no-store");
    expect(readTrafficSnapshot).not.toHaveBeenCalled();

    const available = await GET(request("?range=6h&group=LIFECYCLE"));
    expect(available.status).toBe(200);
    expect(available.headers.get("Cache-Control")).toBe("private, no-store");
    await expect(available.json()).resolves.toEqual({ state: "disabled" });
    expect(readTrafficSnapshot).toHaveBeenCalledWith({ range: "6h", group: "LIFECYCLE" });
    expect(authenticateBearerRequest).toHaveBeenCalledWith(expect.any(NextRequest), ["ADMINISTRATOR"]);

    vi.mocked(readTrafficSnapshot).mockRejectedValue(new Error("Synthetic private connection details."));
    const failed = await GET(request());
    expect(failed.status).toBe(503);
    expect(failed.headers.get("Cache-Control")).toBe("private, no-store");
    await expect(failed.json()).resolves.toEqual({ error: "Traffic data is unavailable." });
  });
});
