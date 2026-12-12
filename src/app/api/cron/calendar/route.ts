import { createHash, timingSafeEqual } from "node:crypto";
import { runCalendarTick } from "@/lib/calendar/worker";

export const runtime = "nodejs";
const digest = (value: string) => createHash("sha256").update(value).digest();

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const headers = { "Cache-Control": "no-store" };
  if (!secret || Buffer.byteLength(secret) < 32) return new Response(null, { status: 503, headers });
  if (!timingSafeEqual(digest(request.headers.get("authorization") ?? ""), digest("Bearer " + secret))) {
    return new Response(null, { status: 401, headers });
  }
  try {
    return Response.json(await runCalendarTick(), { headers });
  } catch {
    console.error("[calendar] Reminder delivery failed. Retry the tick.");
    return new Response(null, { status: 503, headers });
  }
}
