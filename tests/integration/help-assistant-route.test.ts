import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/help/assistant/route";
import { SESSION_COOKIE_NAME, verifyFirebaseSessionCookie } from "@/lib/firebase/admin";
import { configuredHelpProvider } from "@/lib/help/provider";
import { reserveHelpCompletion } from "@/lib/help/quota";
import { prisma } from "@/lib/prisma/client";
import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME } from "@/lib/security/request-shared";
import { SESSION_ACTIVITY_COOKIE_NAME } from "@/lib/security/session";
import type { AppUserRole } from "@/types/auth";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/firebase/admin", async (load) => ({
  ...await load<typeof import("@/lib/firebase/admin")>(),
  verifyFirebaseSessionCookie: vi.fn(),
}));
vi.mock("@/lib/prisma/client", () => ({ prisma: { user: { findUnique: vi.fn() } } }));
vi.mock("@/lib/help/provider", () => ({ configuredHelpProvider: vi.fn() }));
vi.mock("@/lib/help/quota", () => ({ reserveHelpCompletion: vi.fn() }));

const origin = "http://localhost:3000";
const sampleQuestion = { question: "How do I submit a progress milestone report?" };

function request(data: object, role?: AppUserRole, extraHeaders: Record<string, string> = {}) {
  const headers = new Headers({ origin, "Content-Type": "application/json" });
  if (role) {
    headers.set("cookie", `${SESSION_COOKIE_NAME}=${role}; ${SESSION_ACTIVITY_COOKIE_NAME}=${Date.now()}; ${CSRF_COOKIE_NAME}=test-csrf`);
    headers.set(CSRF_HEADER_NAME, "test-csrf");
  }
  for (const [key, value] of Object.entries(extraHeaders)) headers.set(key, value);
  return new NextRequest(`${origin}/api/help/assistant`, { method: "POST", headers, body: JSON.stringify(data) });
}

describe("Help Assistant request boundary", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(verifyFirebaseSessionCookie).mockImplementation(async (role) => ({ uid: "current-user", role } as never));
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: "internal-user", firebaseUid: "current-user", role: "STUDENT", isActive: true, email: "fixture@example.test",
    } as never);
    vi.mocked(reserveHelpCompletion).mockResolvedValue(true);
  });

  it("denies missing sessions, alternate authentication, and invalid CSRF before calling a provider", async () => {
    for (const response of [
      await POST(request(sampleQuestion)),
      await POST(request(sampleQuestion, "STUDENT", { authorization: "Bearer test-token" })),
      await POST(request(sampleQuestion, "STUDENT", { [CSRF_HEADER_NAME]: "incorrect" })),
      await POST(request(sampleQuestion, "STUDENT", { origin: "https://another.example.test" })),
    ]) {
      expect([401, 403]).toContain(response.status);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
    }
    expect(configuredHelpProvider).not.toHaveBeenCalled();
  });

  it("checks current role and rejects oversized or unsupported input shape", async () => {
    const mismatch = await POST(request(sampleQuestion, "HOD"));
    expect(mismatch.status).toBe(403);
    const roleOverride = await POST(request({ ...sampleQuestion, role: "HOD" }, "STUDENT"));
    expect(roleOverride.status).toBe(400);
    const oversized = await POST(request({ question: "a".repeat(5_000) }, "STUDENT"));
    expect(oversized.status).toBe(413);
    expect((await POST(request({ question: "a".repeat(301) }, "STUDENT"))).status).toBe(400);
    expect((await POST(request({ ...sampleQuestion, previousQuestion: "a".repeat(301) }, "STUDENT"))).status).toBe(400);
    expect(configuredHelpProvider).not.toHaveBeenCalled();
  });

  it("responds with authorized related articles when the provider is disabled", async () => {
    const response = await POST(request(sampleQuestion, "STUDENT"));
    expect(response.status).toBe(200);
    expect(response.headers.get("vary")).toBe("Cookie");
    await expect(response.json()).resolves.toMatchObject({
      reason: "unavailable", articles: [{ href: "/dashboard/help/student-progress" }],
    });
    expect(reserveHelpCompletion).not.toHaveBeenCalled();
  });

  it("returns a typed quota fallback and never calls the provider after quota denial", async () => {
    const provider = vi.fn();
    vi.mocked(configuredHelpProvider).mockReturnValue(provider);
    vi.mocked(reserveHelpCompletion).mockResolvedValue(false);
    const response = await POST(request(sampleQuestion, "STUDENT"));
    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toMatchObject({ kind: "related", reason: "limited" });
    expect(reserveHelpCompletion).toHaveBeenCalledWith("internal-user");
    expect(provider).not.toHaveBeenCalled();
  });

  it("streams only validated authorized sections with a completion frame", async () => {
    const provider = vi.fn(async () => ({ sections: [{ articleId: "student-progress", stepNumbers: [1, 2] }] }));
    vi.mocked(configuredHelpProvider).mockReturnValue(provider);
    const response = await POST(request({ question: "What is the next step?", previousQuestion: sampleQuestion.question }, "STUDENT", {
      accept: "application/x-ndjson",
    }));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/x-ndjson");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const frames = (await response.text()).trim().split("\n").map((line) => JSON.parse(line));
    expect(frames).toMatchObject([
      { type: "section", section: { citation: { href: "/dashboard/help/student-progress" }, steps: expect.any(Array) } },
      { type: "done" },
    ]);
    expect(frames[0].section.steps).toHaveLength(2);
    expect(JSON.stringify(provider.mock.calls)).not.toContain("What is the next step");
  });

  it("streams related fallback instead of revealing an unauthorized provider selection", async () => {
    vi.mocked(configuredHelpProvider).mockReturnValue(async () => ({ sections: [{ articleId: "hod-admission", stepNumbers: [1] }] }));
    const response = await POST(request(sampleQuestion, "STUDENT", { accept: "application/x-ndjson" }));
    const body = await response.text();
    expect(body).not.toContain("hod-admission");
    expect(body.trim().split("\n").map((line) => JSON.parse(line))).toMatchObject([
      { type: "related", reply: { kind: "related", reason: "invalid" } }, { type: "done" },
    ]);
  });

  it("retains the quota status and completion marker for streaming clients", async () => {
    vi.mocked(configuredHelpProvider).mockReturnValue(vi.fn());
    vi.mocked(reserveHelpCompletion).mockResolvedValue(false);
    const response = await POST(request(sampleQuestion, "STUDENT", { accept: "application/x-ndjson" }));
    expect(response.status).toBe(429);
    expect((await response.text()).trim().split("\n").map((line) => JSON.parse(line))).toMatchObject([
      { type: "related", reply: { kind: "related", reason: "limited" } }, { type: "done" },
    ]);
  });
});
