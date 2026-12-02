import { NextResponse } from "next/server";

import { messageRoute, recipientSearch } from "@/lib/messages/http";
import { findRecipients } from "@/lib/messages/service";

export const dynamic = "force-dynamic";

export const GET = messageRoute(async (request, { auth }) => {
  const query = request.nextUrl.searchParams.get("name");
  const name = query === null ? undefined : recipientSearch.parse(query);
  return NextResponse.json({ recipients: await findRecipients(auth.userId, name) });
});
