import { NextResponse } from "next/server";

import { inboxCursor, messageRoute, readMessageJson, recipientSearch, startInput } from "@/lib/messages/http";
import { listConversations, startConversation } from "@/lib/messages/service";

export const dynamic = "force-dynamic";

export const GET = messageRoute(async (request, { auth }) => {
  const cursor = inboxCursor(request.nextUrl.searchParams.get("before"));
  const name = request.nextUrl.searchParams.get("name");
  return NextResponse.json(await listConversations(auth.userId, cursor, request.nextUrl.searchParams.get("archived") === "true",
    name === null ? undefined : recipientSearch.parse(name)));
});

export const POST = messageRoute(async (request, { auth }) => {
  const { recipientId } = await readMessageJson(request, startInput);
  return NextResponse.json(await startConversation(auth.userId, recipientId));
});
