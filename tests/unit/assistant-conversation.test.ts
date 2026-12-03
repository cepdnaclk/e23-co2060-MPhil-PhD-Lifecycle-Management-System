import { describe, expect, it } from "vitest";
import { conversationReducer, initialConversation } from "@/lib/help/conversation";
import type { HelpReply } from "@/lib/help/contract";

const reply: HelpReply = { kind: "related", reason: "unavailable", articles: [] };
const start = { type: "start", id: 1, question: "How do I submit a report?", previousQuestion: "" } as const;

describe("assistant conversation lifecycle", () => {
  it("ignores stale replies after cancellation, a new request and account reset", () => {
    const pending = conversationReducer(initialConversation, start);
    const stopped = conversationReducer(pending, { type: "cancel" });
    expect(stopped.phase).toBe("cancelled");
    expect(conversationReducer(stopped, { type: "finish", id: 1, reply })).toBe(stopped);
    const next = conversationReducer(stopped, { ...start, id: 2 });
    expect(conversationReducer(next, { type: "reply", id: 1, reply })).toBe(next);
    const cleared = conversationReducer(next, { type: "reset" });
    expect(conversationReducer(cleared, { type: "finish", id: 2, reply })).toBe(initialConversation);
  });

  it("restores the previous completed answer when a new request is stopped before any result", () => {
    const completed = conversationReducer(conversationReducer(initialConversation, start), { type: "finish", id: 1, reply });
    const pending = conversationReducer(completed, { ...start, id: 2, question: "What comes next?", previousQuestion: start.question });
    expect(pending.reply).toBeNull();
    const stopped = conversationReducer(pending, { type: "cancel" });
    expect(stopped.reply).toEqual(reply);
    expect(stopped.previousReply).toBeNull();
  });

  it("keeps a partial result with a clear interruption notice", () => {
    const pending = conversationReducer(initialConversation, start);
    const streamed = conversationReducer(pending, { type: "reply", id: 1, reply });
    const stopped = conversationReducer(streamed, { type: "cancel" });
    expect(stopped.reply).toEqual(reply);
    expect(stopped.notice).toContain("incomplete");
  });

  it("removes question and answer content if authentication expires", () => {
    const pending = conversationReducer(initialConversation, start);
    const expired = conversationReducer(pending, { type: "fail", id: 1, message: "Sign in again.", sessionExpired: true });
    expect(expired.lastQuestion).toBe("");
    expect(expired.previousQuestion).toBe("");
    expect(expired.reply).toBeNull();
    expect(expired.sessionExpired).toBe(true);
  });
});
