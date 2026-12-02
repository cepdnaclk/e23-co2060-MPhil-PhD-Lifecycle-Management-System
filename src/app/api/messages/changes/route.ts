import { NextResponse } from "next/server";

import { messagingChanges } from "@/lib/messages/changes";
import { feedCursor, messageRoute } from "@/lib/messages/http";
import { watchMessagingChanges } from "@/lib/messages/listener";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const GET = messageRoute(async (request, { auth }) => {
  const after = feedCursor(request.nextUrl.searchParams.get("after"));
  if (after === null || request.nextUrl.searchParams.get("wait") !== "1") {
    return NextResponse.json(await messagingChanges(auth.userId, after));
  }
  const watcher = watchMessagingChanges(auth.userId, request.signal);
  try {
    await watcher.ready;
    const current = await messagingChanges(auth.userId, after);
    if (current.reset || current.changes.length) return NextResponse.json(current);
    await watcher.wait();
    return NextResponse.json(await messagingChanges(auth.userId, after));
  } finally {
    watcher.close();
  }
});
