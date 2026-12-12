import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { readAccountJson } from "@/lib/account/http";
import { AccountError } from "@/lib/account/service";
import { withAuth } from "@/lib/firebase/with-auth";
import { RequestSecurityError } from "@/lib/security/request";
import { APP_USER_ROLES } from "@/types/auth";
import { withSerializableRetry } from "@/lib/prisma/transactions";
import { readCalendar } from "@/lib/calendar/read";
import { mutateCalendar } from "@/lib/calendar/mutate";
import { CalendarError, command, period } from "@/lib/calendar/schemas";

const authorize = withAuth(async (request, { auth }) => {
  try {
    if (request.headers.get("x-calendar-viewer") !== auth.userId) throw new CalendarError("Your session has changed. Reload the page.", 401);
    if (request.method === "GET") {
      const query = period.parse(Object.fromEntries(request.nextUrl.searchParams));
      return NextResponse.json(await withSerializableRetry((db) => readCalendar(db, auth, query)));
    }
    const input = command.parse(await readAccountJson(request, 48 * 1024));
    return NextResponse.json(await withSerializableRetry((db) => mutateCalendar(db, auth, input)));
  } catch (error) {
    if (error instanceof CalendarError || error instanceof AccountError || error instanceof RequestSecurityError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof z.ZodError) return NextResponse.json({ error: "Check the dates, audience and fields. Links must use HTTPS." }, { status: 400 });
    console.error("[calendar] Request failed", { method: request.method, type: error instanceof Error ? error.name : "unknown" });
    return NextResponse.json({ error: "Calendar temporarily unavailable. Try again." }, { status: 503 });
  }
}, [...APP_USER_ROLES]);

async function calendarRoute(request: NextRequest) {
  const response = await authorize(request);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.append("Vary", "Cookie, Authorization");
  return response;
}

export { calendarRoute as GET, calendarRoute as POST };
