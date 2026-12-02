import { NextResponse } from "next/server";

import { forwardMessage } from "@/lib/messages/actions";
import { conversationId, forwardInput, messageRoute, readMessageJson } from "@/lib/messages/http";

export const dynamic = "force-dynamic";

export const POST = messageRoute<{ id: string }>(async (request, { auth, params }) => {
  const { destination, sequence, clientSendId } = await readMessageJson(request, forwardInput);
  return NextResponse.json(await forwardMessage(auth.userId, conversationId(params?.id), sequence, destination, clientSendId));
});
