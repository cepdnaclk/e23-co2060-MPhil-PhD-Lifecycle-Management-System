import { Prisma } from "@prisma/client";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { readAccountJson } from "@/lib/account/http";
import { AccountError } from "@/lib/account/service";
import { withAuth, type AuthenticatedRouteHandler } from "@/lib/firebase/with-auth";
import { RequestSecurityError } from "@/lib/security/request";
import { APP_USER_ROLES } from "@/types/auth";
import { GROUP_SCOPES, MESSAGE_ATTACHMENT_COUNT, MESSAGE_BODY_LIMIT, MESSAGE_REACTIONS, MESSAGE_SEARCH_MIN, MESSAGE_VIEWER_HEADER } from "./contract";
import { MessageError } from "./access";

export const safeText = (value: string) => !/[\u0000\uD800-\uDFFF]/u.test(value);
const uuid = z.uuid();
export const recipientSearch = z.string().trim().min(MESSAGE_SEARCH_MIN).max(80).refine(safeText);
export const appUserId = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
export const startInput = z.strictObject({ recipientId: appUserId });
export const positiveSequence = z.int().min(1).max(2_147_483_647);
export const messageBody = z.string().trim().max(MESSAGE_BODY_LIMIT).refine(safeText);
export const sendInput = z.strictObject({
  clientSendId: uuid,
  body: messageBody,
  replyToSequence: positiveSequence.optional(),
  announcement: z.boolean().optional(),
  attachmentIds: z.array(uuid).max(MESSAGE_ATTACHMENT_COUNT).refine((ids) => ids.length === new Set(ids).size).optional(),
}).refine(({ body, attachmentIds }) => Boolean(body || attachmentIds?.length));
export const markReadInput = z.strictObject({ sequence: positiveSequence });
export const groupScopeInput = z.enum(GROUP_SCOPES);
const groupName = z.string().trim().min(1).max(100).refine(safeText);
const groupDescription = z.string().trim().max(500).refine(safeText);
export const createGroupInput = z.strictObject({
  name: groupName, description: groupDescription.optional(), scope: groupScopeInput, memberIds: z.array(appUserId).min(1).max(49),
});
export const groupActionInput = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("details"), name: groupName, description: groupDescription.nullable(), imageId: uuid.nullable().optional() }),
  z.strictObject({ action: z.enum(["add", "remove", "transfer"]), userId: appUserId }),
  z.strictObject({ action: z.literal("manager"), userId: appUserId, enabled: z.boolean() }),
  z.strictObject({ action: z.literal("leave") }),
]);
export const messageActionInput = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("edit"), body: messageBody.refine(Boolean), version: positiveSequence }),
  z.strictObject({ action: z.enum(["withdraw", "hide"]) }),
  z.strictObject({ action: z.literal("react"), emoji: z.enum(MESSAGE_REACTIONS).nullable() }),
]);
export const forwardInput = z.strictObject({ sequence: positiveSequence, destination: uuid, clientSendId: uuid });
export const preferenceInput = z.strictObject({
  pinned: z.boolean().optional(), archived: z.boolean().optional(), muted: z.boolean().optional(), manualUnread: z.boolean().optional(),
}).refine((value) => Object.keys(value).length > 0);
export const threadSearchInput = z.strictObject({
  query: z.string().trim().min(2).max(150).refine(safeText).optional(), senderId: appUserId.optional(),
  before: z.iso.date().optional(), after: z.iso.date().optional(), cursor: positiveSequence.optional(),
  media: z.enum(["document", "image", "audio", "link"]).optional(),
}).refine(({ query, senderId, before, after, media }) => Boolean(query || senderId || before || after || media));

export function sequenceParam(value: string | undefined | null) {
  if (typeof value !== "string" || !/^\d{1,10}$/.test(value)) throw new MessageError("Invalid message sequence.", 400);
  return positiveSequence.parse(Number(value));
}

export function messageRoute<TParams = Record<string, string>>(action: AuthenticatedRouteHandler<TParams>) {
  const handler = withAuth<TParams>(async (request, context) => {
    const expectedViewer = request.headers.get(MESSAGE_VIEWER_HEADER);
    if (expectedViewer !== null && expectedViewer !== context.auth.userId) {
      return NextResponse.json({ error: "Your session has changed." }, { status: 401 });
    }
    try {
      return await action(request, context);
    } catch (error) {
      if (error instanceof MessageError || error instanceof AccountError || error instanceof RequestSecurityError) {
        return NextResponse.json({ error: error.message }, {
          status: error.status,
          headers: error.status === 429 ? { "Retry-After": "60" } : undefined,
        });
      }
      if (error instanceof z.ZodError) {
        return NextResponse.json({ error: "Check the values and try again." }, { status: 400 });
      }
      // Older databases may still serve the dashboard while messaging migrations are pending.
      if (error instanceof Prisma.PrismaClientKnownRequestError && (
        error.code === "P2021" || error.code === "P2022" ||
        (error.code === "P2010" && (error.meta?.code === "42P01" || error.meta?.code === "42703"))
      )) {
        return NextResponse.json({ error: "Messaging is temporarily unavailable." }, { status: 503 });
      }
      console.error("[messages] Request failed.", { method: request.method });
      return NextResponse.json({ error: "Messages are temporarily unavailable. Try again." }, { status: 500 });
    }
  }, [...APP_USER_ROLES]);

  return async (request: NextRequest, context: { params: Promise<TParams> }) => {
    const response = request.headers.has("authorization")
      ? NextResponse.json({ error: "An application session is required." }, { status: 401 })
      : await handler(request, context);
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.append("Vary", "Cookie");
    return response;
  };
}

export function readMessageJson<T>(request: Request, schema: z.ZodType<T>) {
  // Escaped Unicode can require six JSON bytes per browser textarea code unit.
  return readAccountJson(request, MESSAGE_BODY_LIMIT * 6 + 256).then((value) => schema.parse(value));
}

export function conversationId(value: string | undefined) {
  const id = uuid.safeParse(value);
  if (!id.success) throw new MessageError("Conversation not found.", 404);
  return id.data;
}

export function inboxCursor(value: string | null) {
  if (value === null) return null;
  if (/^[A-Za-z0-9_-]{82,84}$/.test(value)) {
    const decoded = Buffer.from(value, "base64url").toString();
    const pinned = decoded.startsWith("p:");
    const [timestamp, id, extra] = (pinned ? decoded.slice(2) : decoded).split("/");
    const date = z.iso.datetime({ precision: 3 }).safeParse(timestamp);
    if (date.success && extra === undefined && uuid.safeParse(id).success) return { id, pinned, updatedAt: new Date(date.data) };
  }
  throw new MessageError("Invalid inbox cursor.", 400);
}

export function feedCursor(value: string | null) {
  if (value === null) return null;
  if (!/^\d{1,19}$/.test(value) || BigInt(value) > BigInt("9223372036854775807")) {
    throw new MessageError("Invalid change cursor.", 400);
  }
  return BigInt(value);
}

export function historyCursors(params: URLSearchParams) {
  const before = params.get("before");
  const after = params.get("after");
  if (before !== null && after !== null) throw new MessageError("Use one history cursor at a time.", 400);
  const cursor = before ?? after;
  if (cursor === null) return {};
  if (!/^\d{1,10}$/.test(cursor)) throw new MessageError("Invalid history cursor.", 400);
  const parsed = z.int().min(before === null ? 0 : 1).max(2_147_483_647).parse(Number(cursor));
  return before === null ? { after: parsed } : { before: parsed };
}
