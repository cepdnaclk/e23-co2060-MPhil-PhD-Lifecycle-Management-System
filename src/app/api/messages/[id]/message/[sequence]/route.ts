import { NextResponse } from "next/server";

import { changeMessage, readOneMessage } from "@/lib/messages/actions";
import { conversationId, messageActionInput, messageRoute, readMessageJson, sequenceParam } from "@/lib/messages/http";

type Params = { id: string; sequence: string };
export const dynamic = "force-dynamic";

export const GET = messageRoute<Params>(async (_request, { auth, params }) =>
  NextResponse.json(await readOneMessage(auth.userId, conversationId(params?.id), sequenceParam(params?.sequence))));

export const PATCH = messageRoute<Params>(async (request, { auth, params }) => {
  const input = await readMessageJson(request, messageActionInput);
  await changeMessage(auth.userId, conversationId(params?.id), sequenceParam(params?.sequence), input);
  return new NextResponse(null, { status: 204 });
});
