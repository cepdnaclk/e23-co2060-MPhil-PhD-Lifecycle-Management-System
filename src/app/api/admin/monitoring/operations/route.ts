import { UserRole } from "@prisma/client";
import { NextResponse, type NextRequest } from "next/server";

import { withAuth } from "@/lib/firebase/with-auth";
import { readOperationsSnapshot } from "@/lib/monitoring/operations-store";

export const dynamic = "force-dynamic";

const checkOperations = withAuth(async () => {
  try {
    return NextResponse.json(await readOperationsSnapshot());
  } catch {
    return NextResponse.json({ error: "System check is unavailable." }, { status: 503 });
  }
}, [UserRole.ADMINISTRATOR]);

export async function GET(request: NextRequest) {
  const response = await checkOperations(request);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
