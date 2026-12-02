import { NextResponse } from "next/server";

import { updatePreferences } from "@/lib/messages/actions";
import { conversationId, messageRoute, preferenceInput, readMessageJson } from "@/lib/messages/http";

export const dynamic = "force-dynamic";

export const PATCH = messageRoute<{ id: string }>(async (request, { auth, params }) => {
  await updatePreferences(auth.userId, conversationId(params?.id), await readMessageJson(request, preferenceInput));
  return new NextResponse(null, { status: 204 });
});
