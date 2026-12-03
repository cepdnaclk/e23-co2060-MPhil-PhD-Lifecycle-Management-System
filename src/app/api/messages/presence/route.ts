import { NextResponse } from "next/server";

import { messageRoute } from "@/lib/messages/http";
import { refreshMessagingPresence } from "@/lib/messages/presence";

export const POST = messageRoute(async (_request, { auth }) =>
  NextResponse.json(await refreshMessagingPresence(auth.userId)));
