import { NextResponse } from "next/server";

import { changeGroup, groupDetails } from "@/lib/messages/groups";
import { conversationId, groupActionInput, messageRoute, readMessageJson } from "@/lib/messages/http";

export const dynamic = "force-dynamic";

export const GET = messageRoute<{ id: string }>(async (_request, { auth, params }) =>
  NextResponse.json(await groupDetails(auth.userId, conversationId(params?.id))));

export const PATCH = messageRoute<{ id: string }>(async (request, { auth, params }) => {
  const input = await readMessageJson(request, groupActionInput);
  await changeGroup(auth, conversationId(params?.id), input);
  return new NextResponse(null, { status: 204 });
});
