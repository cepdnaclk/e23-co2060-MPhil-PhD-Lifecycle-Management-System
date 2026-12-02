import { NextResponse } from "next/server";

import { conversationWindow, searchMessages } from "@/lib/messages/actions";
import { conversationId, messageRoute, readMessageJson, sequenceParam, threadSearchInput } from "@/lib/messages/http";

export const dynamic = "force-dynamic";

export const GET = messageRoute<{ id: string }>(async (request, { auth, params }) =>
  NextResponse.json(await conversationWindow(auth.userId, conversationId(params?.id), sequenceParam(request.nextUrl.searchParams.get("sequence")))));

export const POST = messageRoute<{ id: string }>(async (request, { auth, params }) => {
  const input = await readMessageJson(request, threadSearchInput);
  return NextResponse.json(await searchMessages(auth.userId, conversationId(params?.id), input));
});
