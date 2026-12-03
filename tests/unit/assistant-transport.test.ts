import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { requestAssistant } from "@/lib/help/assistant-transport";
import { assistantFrames, ASSISTANT_RESPONSE_BYTE_LIMIT } from "@/lib/help/assistant-protocol";
import type { HelpReply } from "@/lib/help/contract";
import { secureFetch } from "@/lib/security/client-request";

vi.mock("@/lib/security/client-request", () => ({ secureFetch: vi.fn() }));

const answer: HelpReply = { kind: "answer", sections: [
  { citation: { title: "Progress", href: "/dashboard/help/student-progress" }, steps: ["Choose the milestone. Then check your supervisor’s comments."] },
  { citation: { title: "Proposal", href: "/dashboard/help/student-proposal" }, steps: ["Open Proposals."] },
] };
const related: HelpReply = { kind: "related", reason: "unavailable", articles: [] };
const toWire = (reply: HelpReply) => assistantFrames(reply).map((frame) => JSON.stringify(frame)).join("\n") + "\n";

function chunked(body: string, chunkSize = 11, status = 200) {
  const bytes = new TextEncoder().encode(body);
  let offset = 0;
  return new Response(new ReadableStream({ pull(controller) {
    if (offset >= bytes.length) { controller.close(); return; }
    controller.enqueue(bytes.slice(offset, offset += chunkSize));
  } }), { status, headers: { "Content-Type": "application/x-ndjson; charset=utf-8" } });
}

function ask(onReply = vi.fn(), signal = new AbortController().signal) {
  return requestAssistant({ question: "How do I submit a progress report?", previousQuestion: "How do I submit a proposal?", signal, onReply });
}

describe("assistant response transport", () => {
  beforeEach(() => vi.resetAllMocks());
  afterEach(() => vi.useRealTimers());

  it("buffers fragmented UTF-8 frames into immutable cumulative sections and a final reply", async () => {
    vi.mocked(secureFetch).mockResolvedValue(chunked(toWire(answer), 1));
    const onReply = vi.fn();
    await expect(ask(onReply)).resolves.toEqual(answer);
    expect(onReply.mock.calls.map(([reply]) => reply.sections.length)).toEqual([1, 2, 2]);
    expect(onReply.mock.calls[0][0].sections).toHaveLength(1);
    expect(secureFetch).toHaveBeenCalledWith("/api/help/assistant", expect.objectContaining({
      method: "POST", cache: "no-store", headers: expect.objectContaining({ Accept: "application/x-ndjson" }),
      body: JSON.stringify({ question: "How do I submit a progress report?", previousQuestion: "How do I submit a proposal?" }),
    }));
  });

  it("reads the legacy JSON response and typed rate-limit fallback", async () => {
    vi.mocked(secureFetch).mockResolvedValueOnce(Response.json(answer));
    await expect(ask()).resolves.toEqual(answer);
    const limited: HelpReply = { ...related, reason: "limited" };
    vi.mocked(secureFetch).mockResolvedValueOnce(chunked(toWire(limited), 5, 429));
    await expect(ask()).resolves.toEqual(limited);
  });

  it.each([401, 403])("classifies status %s as a session error without displaying server content", async (status) => {
    vi.mocked(secureFetch).mockResolvedValue(Response.json({ error: "Private server detail" }, { status }));
    const onReply = vi.fn();
    await expect(ask(onReply)).rejects.toMatchObject({ kind: "session" });
    expect(onReply).not.toHaveBeenCalled();
  });

  it.each([
    ["", "empty body"],
    [JSON.stringify({ type: "done" }), "empty result"],
    [JSON.stringify(assistantFrames(answer)[0]) + "\n", "missing completion"],
    [toWire(related) + JSON.stringify({ type: "done" }), "duplicate completion"],
    [toWire(related).replace('"unavailable"', '"invented"'), "unknown fallback"],
    [toWire(answer).replace("/dashboard/help/student-progress", "javascript:alert(1)"), "unsafe link"],
    [toWire(answer).replace("/dashboard/help/student-proposal", "/dashboard/help/student-progress"), "duplicate section"],
    [JSON.stringify(assistantFrames(related)[0]) + "\n" + toWire(answer), "mixed result kinds"],
    ["{".repeat(ASSISTANT_RESPONSE_BYTE_LIMIT + 1), "oversized body"],
  ])("rejects malformed or incomplete response case %#", async (body) => {
    vi.mocked(secureFetch).mockResolvedValue(chunked(body, 512));
    await expect(ask()).rejects.toMatchObject({ kind: "invalid" });
  });

  it("rejects declared oversized and unsupported response formats before reading", async () => {
    vi.mocked(secureFetch).mockResolvedValueOnce(new Response("server HTML", { headers: { "Content-Type": "text/html" } }));
    await expect(ask()).rejects.toMatchObject({ kind: "invalid" });
    vi.mocked(secureFetch).mockResolvedValueOnce(new Response("{}", { headers: {
      "Content-Type": "application/json", "Content-Length": String(ASSISTANT_RESPONSE_BYTE_LIMIT + 1),
    } }));
    await expect(ask()).rejects.toMatchObject({ kind: "invalid" });
  });

  it("cancels a reader waiting between frames and never publishes later content", async () => {
    const controller = new AbortController();
    const cancel = vi.fn();
    vi.mocked(secureFetch).mockResolvedValue(new Response(new ReadableStream({ cancel }), {
      headers: { "Content-Type": "application/x-ndjson" },
    }));
    const onReply = vi.fn();
    const pending = ask(onReply, controller.signal);
    await Promise.resolve();
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(onReply).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalled();
  });

  it("does not start an already-cancelled request or send oversized context", async () => {
    await expect(ask(vi.fn(), AbortSignal.abort())).rejects.toMatchObject({ name: "AbortError" });
    await expect(requestAssistant({ question: "a".repeat(301), signal: new AbortController().signal, onReply: vi.fn() }))
      .rejects.toMatchObject({ kind: "invalid" });
    expect(secureFetch).not.toHaveBeenCalled();
  });

  it("classifies a connection failure independently from malformed response data", async () => {
    vi.mocked(secureFetch).mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(ask()).rejects.toMatchObject({ kind: "network" });
  });
});
