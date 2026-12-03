import { z } from "zod";

import type { HelpReply } from "./contract";

export const ASSISTANT_STREAM_TYPE = "application/x-ndjson";
export const ASSISTANT_RESPONSE_BYTE_LIMIT = 32_768;

const citationSchema = z.strictObject({
  title: z.string().trim().min(1).max(200),
  // Only documentation links are part of this protocol. Provider-selected URLs
  // and arbitrary paths are never accepted as navigation actions.
  href: z.string().regex(/^\/dashboard\/help\/[a-z][a-z0-9-]{0,59}$/),
});

export const assistantSectionSchema = z.strictObject({
  citation: citationSchema,
  steps: z.array(z.string().trim().min(1).max(2_000)).min(1).max(4),
});

const relatedSchema = z.strictObject({
  kind: z.literal("related"),
  reason: z.enum(["unsupported", "unavailable", "timeout", "limited", "invalid"]),
  articles: z.array(citationSchema).max(3),
});

export const assistantReplySchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("answer"), sections: z.array(assistantSectionSchema).min(1).max(3) }),
  relatedSchema,
]);

export const assistantFrameSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("section"), section: assistantSectionSchema }),
  z.strictObject({ type: z.literal("related"), reply: relatedSchema }),
  z.strictObject({ type: z.literal("done") }),
]);

export type AssistantFrame = z.infer<typeof assistantFrameSchema>;

export function assistantFrames(reply: HelpReply): AssistantFrame[] {
  return [
    ...(reply.kind === "answer"
      ? reply.sections.map((section) => ({ type: "section" as const, section }))
      : [{ type: "related" as const, reply }]),
    { type: "done" },
  ];
}
