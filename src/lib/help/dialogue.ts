import type { HelpReply } from "./contract";

/** Plain text and explicit inline marks only. Provider HTML is never interpreted. */
export type DialogueInline = string | { text: string; bold?: boolean; href?: string };
type BaseBlock = { id: string; group?: string };
export type DialogueBlock = BaseBlock & (
  | { kind: "paragraph" | "heading"; content: DialogueInline[] }
  | { kind: "list"; ordered: boolean; start?: number; items: DialogueInline[][] }
  | { kind: "table"; headers: string[]; rows: string[][] }
  | { kind: "code"; code: string; language?: string }
  | { kind: "reference" | "action"; label: string; href: string }
);
export type DialogueSegment = {
  id: string;
  blocks: DialogueBlock[];
  sourceIds: string[];
  text: string;
  readingView: boolean;
};
export type DialogueMeasure = {
  width: number;
  height: number;
  lineHeight: number;
  measureText: (text: string) => number;
};

export const fallbackExplanations = {
  unsupported: "I can help with the PGSMS workflows in the Help Center. Try asking how to complete a specific task.",
  unavailable: "Live answers are unavailable right now. These Help Center guides may help you continue.",
  timeout: "That took longer than expected. You can try again or explore these Help Center guides.",
  limited: "We have reached the request limit for now. You can still explore the Help Center and try again later.",
  invalid: "I could not verify that answer. You can try again or use the checked Help Center guides.",
} satisfies Record<Extract<HelpReply, { kind: "related" }>["reason"], string>;

export function safeDialogueHref(href: string): string | undefined {
  if (/[\\\u0000-\u0020]/.test(href) || href.includes("//")) return;
  return /^\/(?:dashboard|help)(?:\/|$|[?#])/.test(href) ? href : undefined;
}

export function inlineText(content: DialogueInline[]) {
  return content.map((part) => typeof part === "string" ? part : part.text).join("");
}

export function blockText(block: DialogueBlock): string {
  switch (block.kind) {
    case "paragraph": case "heading": return inlineText(block.content);
    case "list": return block.items.map((item, index) => `${block.ordered ? `${(block.start ?? 1) + index}.` : "•"} ${inlineText(item)}`).join("\n");
    case "table": return [block.headers, ...block.rows].map((row) => row.join(" | ")).join("\n");
    case "code": return block.code;
    case "reference": case "action": return block.label;
  }
}

export function blocksFromReply(reply: HelpReply): DialogueBlock[] {
  if (reply.kind === "related") {
    return [
      { id: `fallback-${reply.reason}`, kind: "paragraph", content: [fallbackExplanations[reply.reason]] },
      ...reply.articles.map(({ title, href }) => ({ id: href, kind: "reference" as const, label: title, href })),
    ];
  }
  return reply.sections.flatMap(({ citation, steps }) => [
    { id: `${citation.href}-title`, group: citation.href, kind: "heading" as const, content: [citation.title] },
    { id: `${citation.href}-steps`, group: citation.href, kind: "list" as const, ordered: true, items: steps.map((step) => [step]) },
    { id: `${citation.href}-reference`, group: citation.href, kind: "reference" as const, label: `Read guide: ${citation.title}`, href: citation.href },
  ]);
}

export function replyToText(reply: HelpReply) {
  return blocksFromReply(reply).map((block) => {
    const href = block.kind === "reference" || block.kind === "action" ? safeDialogueHref(block.href) : undefined;
    return `${blockText(block)}${href ? ` (${href})` : ""}`;
  }).join("\n\n");
}

/** Sentence boundaries from Intl preserve abbreviations better than punctuation splitting. */
function paragraphAtoms(block: Extract<DialogueBlock, { kind: "paragraph" | "heading" }>): DialogueBlock[] {
  if (block.kind === "heading") return [block];
  const text = inlineText(block.content);
  const boundaries = [...new Intl.Segmenter("en", { granularity: "sentence" }).segment(text)].map((part) => part.index + part.segment.length);
  let offset = 0;
  const spans = block.content.map((part) => {
    const start = offset;
    offset += typeof part === "string" ? part.length : part.text.length;
    return { part, start, end: offset };
  });
  const valid = boundaries.filter((boundary) => !spans.some(({ part, start, end }) => typeof part !== "string" && part.href && start < boundary && boundary < end));
  let start = 0;
  return valid.map((end, index) => {
    const content = spans.flatMap((span): DialogueInline[] => {
      if (span.end <= start || span.start >= end) return [];
      const value = typeof span.part === "string" ? span.part : span.part.text;
      const sliced = value.slice(Math.max(start - span.start, 0), Math.min(end - span.start, value.length));
      return [typeof span.part === "string" ? sliced : { ...span.part, text: sliced }];
    });
    start = end;
    return { ...block, id: `${block.id}-sentence-${index}`, content };
  });
}

function atomsFromBlocks(blocks: DialogueBlock[]) {
  return blocks.flatMap((block): DialogueBlock[] => {
    if (block.kind === "paragraph" || block.kind === "heading") return paragraphAtoms(block);
    if (block.kind === "list") return block.items.map((item, index) => ({ ...block, id: `${block.id}-item-${index}`, start: (block.start ?? 1) + index, items: [item] }));
    return [block];
  });
}

/** Uses actual font metrics supplied by the browser; no per-character DOM measurement. */
export function wrappedLineCount(text: string, width: number, measure: (text: string) => number) {
  const available = Math.max(1, width);
  return text.split("\n").reduce((total, paragraph) => {
    let lines = 1;
    let line = "";
    for (const word of paragraph.match(/\S+/g) ?? []) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && measure(candidate) > available) { lines++; line = word; }
      else line = candidate;
      // Long uninterrupted text remains intact semantically; the HTML can wrap it.
      const size = measure(line);
      if (size > available) { lines += Math.ceil(size / available) - 1; line = ""; }
    }
    return total + lines;
  }, 0);
}

export function segmentDialogue(blocks: DialogueBlock[], measure: DialogueMeasure): DialogueSegment[] {
  const segments: DialogueSegment[] = [];
  let pending: DialogueBlock[] = [];
  let used = 0;
  const flush = () => {
    if (!pending.length) return;
    segments.push({ id: pending[0].id, blocks: pending, sourceIds: pending.map(({ id }) => id), text: pending.map(blockText).join("\n\n"), readingView: false });
    pending = []; used = 0;
  };
  for (const block of atomsFromBlocks(blocks)) {
    const complex = block.kind === "table" || block.kind === "code";
    const width = measure.width - (block.kind === "list" ? measure.lineHeight : 0);
    const lines = wrappedLineCount(blockText(block), width, measure.measureText);
    const height = lines * measure.lineHeight * (block.kind === "heading" ? 1.15 : 1) + measure.lineHeight * .55;
    if (complex || height > measure.height) {
      flush();
      segments.push({ id: block.id, blocks: [], sourceIds: [block.id], text: "There is more detail here. Open the full response to read this part comfortably.", readingView: true });
    } else {
      // Completed streamed sections never reflow into an earlier section's last page.
      if (used + height > measure.height || (pending.length && pending[0].group !== block.group)) flush();
      pending.push(block); used += height;
    }
  }
  flush();
  return segments;
}

/** Keep everything already presented stable when a validated stream appends content. */
export function preservePresentedSegments(previous: DialogueSegment[], next: DialogueSegment[], through: number) {
  const prefix = previous.slice(0, through + 1);
  const seen = new Set(prefix.flatMap(({ sourceIds }) => sourceIds));
  const rest = next.flatMap((segment) => {
    if (segment.sourceIds.every((id) => seen.has(id))) return [];
    if (segment.readingView) return [segment];
    const blocks = segment.blocks.filter(({ id }) => !seen.has(id));
    return blocks.length ? [{ ...segment, id: blocks[0].id, blocks, sourceIds: blocks.map(({ id }) => id), text: blocks.map(blockText).join("\n\n") }] : [];
  });
  return [...prefix, ...rest];
}

export function revealWords(text: string) { return text.match(/\S+\s*/g) ?? []; }
export function revealDelay(word: string, speed: "slow" | "natural" | "fast") {
  const base = { slow: 125, natural: 75, fast: 38 }[speed];
  return base + (/[.!?]["')\]]?\s*$/.test(word) ? base * 2.4 : /[,;:]["')\]]?\s*$/.test(word) ? base : 0);
}
