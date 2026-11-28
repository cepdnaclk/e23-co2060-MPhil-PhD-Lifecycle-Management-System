import { describe, expect, it, vi } from "vitest";

import { GET, POST } from "@/app/api/mock/scanner/route";

describe("built-in mock malware scanner route", () => {
  it("returns clean: true when called without auth if no token configured", async () => {
    const request = new Request("http://localhost:3000/api/mock/scanner", {
      method: "POST",
      body: Buffer.from("clean document"),
    });

    const response = await POST(request);
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data).toEqual({ clean: true });
  });

  it("validates token when MALWARE_SCANNER_TOKEN is set", async () => {
    vi.stubEnv("MALWARE_SCANNER_TOKEN", "secret-token");

    const unauthRequest = new Request("http://localhost:3000/api/mock/scanner", {
      method: "POST",
      body: Buffer.from("clean document"),
    });
    const unauthResponse = await POST(unauthRequest);
    expect(unauthResponse.status).toBe(401);

    const authRequest = new Request("http://localhost:3000/api/mock/scanner", {
      method: "POST",
      headers: {
        Authorization: "Bearer secret-token",
      },
      body: Buffer.from("clean document"),
    });
    const authResponse = await POST(authRequest);
    expect(authResponse.status).toBe(200);
    expect(await authResponse.json()).toEqual({ clean: true });

    vi.unstubAllEnvs();
  });

  it("provides a health check GET endpoint", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.status).toBe("ok");
  });
});
