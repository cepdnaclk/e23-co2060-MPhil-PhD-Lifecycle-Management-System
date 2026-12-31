import { databaseUnavailable, ServiceUnavailable, unavailableResponse } from "@/lib/http/availability";
import { NextResponse } from "next/server";

import { captureServerException } from "@/lib/monitoring/sentry";

export async function createServerErrorResponse(input: {
  error: unknown;
  message: string;
  route: string;
  method: string;
  userId?: string | null;
  role?: string | null;
  metadata?: Record<string, unknown>;
}) {
  if (input.error instanceof ServiceUnavailable) return unavailableResponse(input.error.dependency);
  if (databaseUnavailable(input.error)) return unavailableResponse("database");
  await captureServerException(input.error, {
    route: input.route,
    method: input.method,
    userId: input.userId,
    role: input.role,
    status: 500,
    metadata: input.metadata,
  }).catch(() => false);

  return NextResponse.json({ error: input.message }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
}
