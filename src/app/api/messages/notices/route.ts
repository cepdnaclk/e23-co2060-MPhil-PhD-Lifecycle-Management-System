import { NextResponse } from "next/server";

import { messageNotices } from "@/lib/messages/actions";
import { messageRoute } from "@/lib/messages/http";

export const dynamic = "force-dynamic";

export const GET = messageRoute(async (_request, { auth }) => NextResponse.json({ notices: await messageNotices(auth.userId) }));
