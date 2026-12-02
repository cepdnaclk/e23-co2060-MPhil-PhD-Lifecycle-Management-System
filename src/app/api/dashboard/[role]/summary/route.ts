import { UserRole } from "@prisma/client";
import { NextResponse, type NextRequest } from "next/server";

import { AuthError, authenticateBearerRequest } from "@/lib/firebase/auth";
import {
  DashboardAccessError,
  getDashboardSummaryForUser,
} from "@/lib/dashboard/summary";
import { withTrafficMetrics } from "@/lib/monitoring/with-traffic-metrics";
import { isDashboardRole } from "@/types/dashboard";

type RouteParams = {
  role: string;
};

async function getSummary(
  request: NextRequest,
  context: { params: Promise<RouteParams> },
) {
  const requestedRole = (await context.params).role;

  if (!requestedRole) {
    return NextResponse.json({ error: "Dashboard role is required." }, { status: 400 });
  }

  if (!isDashboardRole(requestedRole)) {
    return NextResponse.json({ error: "Unknown dashboard role." }, { status: 404 });
  }

  try {
    const auth = await authenticateBearerRequest(request, [
      UserRole.STUDENT,
      UserRole.SUPERVISOR,
      UserRole.EXAMINER,
      UserRole.ADMINISTRATOR,
      UserRole.HOD,
    ]);
    const summary = await getDashboardSummaryForUser(auth, requestedRole);

    return NextResponse.json({ summary });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    if (error instanceof DashboardAccessError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    return NextResponse.json(
      { error: "Unable to load dashboard summary." },
      { status: 500 },
    );
  }
}

export const GET = withTrafficMetrics("DASHBOARD", getSummary);
