import { describe, expect, it } from "vitest";

import type { HelpReply } from "@/lib/help/contract";
import {
  blocksFromReply, preservePresentedSegments, replyToText, revealDelay, safeDialogueHref,
  segmentDialogue, wrappedLineCount, type DialogueBlock,
} from "@/lib/help/dialogue";

const measure = { width: 300, height: 130, lineHeight: 20, measureText: (text: string) => text.length * 8 };
const reply: HelpReply = {
  kind: "answer",
  sections: [{ citation: { title: "Submit a progress milestone", href: "/dashboard/help/student-progress" }, steps: ["Open your progress workspace.", "Select the current milestone and upload your report.", "Review the information before submitting."] }],
};

describe("character dialogue segmentation", () => {
  it("preserves approved steps, numbering, references, and copyable output", () => {
    const blocks = blocksFromReply(reply);
    expect(blocks.map(({ kind }) => kind)).toEqual(["heading", "list", "reference"]);
    const segments = segmentDialogue(blocks, measure);
    const items = segments.flatMap(({ blocks: parts }) => parts).filter((block) => block.kind === "list");
    expect(items.map((block) => block.start)).toEqual([1, 2, 3]);
    expect(replyToText(reply)).toContain("3. Review the information before submitting.");
    expect(replyToText(reply)).toContain("(/dashboard/help/student-progress)");
    expect(segments.flatMap(({ sourceIds }) => sourceIds)).toHaveLength(5);
  });

  it("uses complete sentences and actual font widths rather than a character quota", () => {
    const blocks: DialogueBlock[] = [{ id: "sentences", kind: "paragraph", content: ["Open the workspace. Choose the current milestone. Review your report before submitting."] }];
    const wide = segmentDialogue(blocks, { ...measure, width: 700, height: 150 });
    const narrow = segmentDialogue(blocks, { ...measure, width: 180, height: 110 });
    expect(wide).toHaveLength(1);
    expect(narrow.length).toBeGreaterThan(wide.length);
    for (const segment of narrow) expect(segment.text.trim()).toMatch(/[.!?]$/);
    expect(narrow.map(({ text }) => text.replace(/\s+/g, " ").trim()).join(" ")).toBe("Open the workspace. Choose the current milestone. Review your report before submitting.");
    const largerFont = segmentDialogue(blocks, { ...measure, lineHeight: 30, measureText: (text) => text.length * 13 });
    expect(largerFont.length).toBeGreaterThan(wide.length);
  });

  it("keeps a link containing punctuation in one sentence atom", () => {
    const blocks: DialogueBlock[] = [{ id: "links", kind: "paragraph", content: ["Read ", { text: "First steps. Then review.", href: "/dashboard/help/student-progress", bold: true }, " Continue with the next milestone."] }];
    const segments = segmentDialogue(blocks, { ...measure, width: 500, height: 70 });
    const linked = segments.flatMap(({ blocks: parts }) => parts).flatMap((block) => block.kind === "paragraph" ? block.content : []).filter((part) => typeof part !== "string" && part.href);
    expect(linked).toEqual([{ text: "First steps. Then review.", href: "/dashboard/help/student-progress", bold: true }]);
  });

  it("routes oversize sentences, tables and code to the full reading view without truncating originals", () => {
    const blocks: DialogueBlock[] = [
      { id: "long", kind: "paragraph", content: ["A very long atomic sentence ".repeat(80) + "."] },
      { id: "table", kind: "table", headers: ["Milestone", "Status"], rows: [["Proposal", "Pending"]] },
      { id: "code", kind: "code", language: "text", code: "one\ntwo\nthree" },
    ];
    const before = JSON.stringify(blocks);
    const segments = segmentDialogue(blocks, measure);
    expect(segments).toHaveLength(3);
    expect(segments.every(({ readingView, blocks: parts }) => readingView && parts.length === 0)).toBe(true);
    expect(JSON.stringify(blocks)).toBe(before);
  });

  it("retains the presented page when a stream appends another guide", () => {
    const first = segmentDialogue(blocksFromReply(reply), measure);
    const appended: HelpReply = { kind: "answer", sections: [...reply.sections, { citation: { title: "Account help", href: "/dashboard/help/account" }, steps: ["Open account settings."] }] };
    const next = segmentDialogue(blocksFromReply(appended), measure);
    const preserved = preservePresentedSegments(first, next, 0);
    expect(preserved[0]).toBe(first[0]);
    expect(preserved.at(-1)?.text).toContain("Account help");
    const ids = preserved.flatMap(({ sourceIds }) => sourceIds);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(next.flatMap(({ sourceIds }) => sourceIds));
  });

  it("provides honest fallback text and safe internal navigation", () => {
    const related = blocksFromReply({ kind: "related", reason: "unavailable", articles: [] });
    expect(related[0]).toMatchObject({ content: [expect.stringContaining("Live answers are unavailable")] });
    for (const href of ["javascript:alert(1)", "https://example.test", "//example.test", "/dashboard\\evil", "/dashboard/\nfoo", "/api/secrets"]) expect(safeDialogueHref(href)).toBeUndefined();
    expect(safeDialogueHref("/dashboard/help/student-progress")).toBe("/dashboard/help/student-progress");
  });

  it("wraps long words without breaking semantic content and pauses at punctuation", () => {
    expect(wrappedLineCount("first second", 50, (text) => text.length * 8)).toBe(2);
    expect(wrappedLineCount("x".repeat(25), 80, (text) => text.length * 8)).toBe(3);
    expect(revealDelay("finished. ", "natural")).toBeGreaterThan(revealDelay("ordinary ", "natural"));
    expect(revealDelay("pause, ", "natural")).toBeGreaterThan(revealDelay("ordinary ", "natural"));
    expect(revealDelay("ordinary ", "slow")).toBeGreaterThan(revealDelay("ordinary ", "fast"));
  });
});
