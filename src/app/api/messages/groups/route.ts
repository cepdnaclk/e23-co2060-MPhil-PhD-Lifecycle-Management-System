import { NextResponse } from "next/server";

import { createGroup, findGroupCandidates } from "@/lib/messages/groups";
import { conversationId, createGroupInput, groupScopeInput, messageRoute, readMessageJson, recipientSearch } from "@/lib/messages/http";

export const dynamic = "force-dynamic";

export const GET = messageRoute(async (request, { auth }) => {
  const params = request.nextUrl.searchParams;
  const scope = groupScopeInput.parse(params.get("scope"));
  const query = params.get("name");
  const name = query === null ? undefined : recipientSearch.parse(query);
  const id = params.get("conversationId");
  return NextResponse.json({ recipients: await findGroupCandidates(auth, scope, name, id === null ? undefined : conversationId(id)) });
});

export const POST = messageRoute(async (request, { auth }) => {
  const body = await readMessageJson(request, createGroupInput);
  return NextResponse.json(await createGroup(auth, body));
});
