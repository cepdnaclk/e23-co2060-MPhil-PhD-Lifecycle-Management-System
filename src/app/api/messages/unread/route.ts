import { NextResponse } from "next/server";

import { messageRoute } from "@/lib/messages/http";
import { hasUnreadMessages } from "@/lib/messages/service";

export const dynamic = "force-dynamic";

export const GET = messageRoute(async (_request, { auth }) => {
  return NextResponse.json(await hasUnreadMessages(auth.userId));
});
