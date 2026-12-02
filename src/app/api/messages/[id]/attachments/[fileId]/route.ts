import { NextResponse } from "next/server";

import { readMessageFile, retireMessageFile } from "@/lib/messages/attachments";
import { conversationId, messageRoute } from "@/lib/messages/http";

type Params = { id: string; fileId: string };
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const GET = messageRoute<Params>(async (request, { auth, params }) =>
  readMessageFile(request, auth.userId, conversationId(params?.id), conversationId(params?.fileId)));

export const DELETE = messageRoute<Params>(async (_request, { auth, params }) => {
  await retireMessageFile(auth.userId, conversationId(params?.id), conversationId(params?.fileId));
  return new NextResponse(null, { status: 204 });
});
