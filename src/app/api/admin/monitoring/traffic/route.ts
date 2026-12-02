import { UserRole } from "@prisma/client";
import { NextResponse, type NextRequest } from "next/server";

import { withAuth } from "@/lib/firebase/with-auth";
import { parseTrafficFilters } from "@/lib/monitoring/traffic-contract";
import { readTrafficSnapshot } from "@/lib/monitoring/traffic-store";

export const dynamic = "force-dynamic";

const getTraffic = withAuth(async (request) => {
  const filters = parseTrafficFilters(request.nextUrl.searchParams);
  if (!filters) {
    return NextResponse.json({ error: "Invalid traffic filters." }, { status: 400 });
  }

  try {
    return NextResponse.json(await readTrafficSnapshot(filters));
  } catch {
    return NextResponse.json({ error: "Traffic data is unavailable." }, { status: 503 });
  }
}, [UserRole.ADMINISTRATOR]);

export async function GET(request: NextRequest) {
  const response = await getTraffic(request);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
