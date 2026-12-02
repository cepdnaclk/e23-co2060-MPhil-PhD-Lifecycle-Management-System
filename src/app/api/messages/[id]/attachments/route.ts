import { NextResponse } from "next/server";

import { stageMessageFile } from "@/lib/messages/attachments";
import { conversationId, messageRoute } from "@/lib/messages/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export const POST = messageRoute<{ id: string }>(async (request, { auth, params }) =>
  NextResponse.json(await stageMessageFile(request, auth.userId, conversationId(params?.id))));
