import { NextResponse } from "next/server";

import { conversationId, historyCursors, markReadInput, messageRoute, readMessageJson, sendInput } from "@/lib/messages/http";
import { markConversationRead, readHistory, sendMessage } from "@/lib/messages/service";

export const dynamic = "force-dynamic";

export const GET = messageRoute<{ id: string }>(async (request, { auth, params }) => {
  const id = conversationId(params?.id);
  const { before, after } = historyCursors(request.nextUrl.searchParams);
  return NextResponse.json(await readHistory(auth.userId, id, before, after));
});

export const POST = messageRoute<{ id: string }>(async (request, { auth, params }) => {
  const id = conversationId(params?.id);
  const { clientSendId, body, ...options } = await readMessageJson(request, sendInput);
  return NextResponse.json(await sendMessage(auth.userId, id, clientSendId, body, options));
});

export const PATCH = messageRoute<{ id: string }>(async (request, { auth, params }) => {
  const id = conversationId(params?.id);
  const { sequence } = await readMessageJson(request, markReadInput);
  await markConversationRead(auth.userId, id, sequence);
  return new NextResponse(null, { status: 204 });
});
