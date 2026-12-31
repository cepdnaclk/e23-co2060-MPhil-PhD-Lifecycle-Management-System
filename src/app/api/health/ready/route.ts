import { prisma } from "@/lib/prisma/client";
import { withDeadline } from "@/lib/http/availability";

export const dynamic = "force-dynamic";

let probe: Promise<unknown> | undefined;
let healthy: boolean | undefined;
let lastProbe = 0;

async function check() {
  if (healthy !== undefined && Date.now() - lastProbe < 1000) return healthy;
  const start = performance.now();
  // Keep the single slot occupied until Prisma actually settles, even after a timeout.
  probe ??= prisma.$queryRaw`SELECT 1 FROM upload_sessions LIMIT 1`
    .finally(() => { probe = undefined; });
  let ok = false;
  try {
    await withDeadline(probe, "database", 1500);
    ok = true;
  } catch {
    // Expose no provider, schema or request details.
  }
  if (healthy !== ok) {
    console.info(JSON.stringify({
      event: "readiness.changed", ready: ok, elapsedMs: Math.round(performance.now() - start),
    }));
  }
  healthy = ok;
  lastProbe = Date.now();
  return ok;
}

export async function GET() {
  const ready = await check();
  return Response.json(
    { status: ready ? "ready" : "unavailable" },
    { status: ready ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
