import { unavailableResponse, withDeadline } from "@/lib/http/availability";

import { prisma } from "@/lib/prisma/client";
import { withTrafficMetrics } from "@/lib/monitoring/with-traffic-metrics";

async function readDirectory() {
  const supervisors = await prisma.supervisor.findMany({
    where: {
      user: { isActive: true, role: "SUPERVISOR" },
    },
    orderBy: {
      user: { displayName: "asc" },
    },
    select: {
      id: true,
      specialization: true,
      user: {
        select: {
          displayName: true,
        },
      },
    },
  });

  return JSON.stringify({ supervisors: supervisors.map(({ id, user, specialization }) => ({
    id, displayName: user.displayName, specialization,
  })) });
}

// Only public directory bytes are shared, and only while this identical read is in flight.
let activeRead: Promise<string> | undefined;
async function listSupervisors() {
  activeRead ??= readDirectory().finally(() => { activeRead = undefined; });
  try {
    const body = await withDeadline(activeRead, "database", 5000);
    return new Response(body, { headers: {
      "Content-Type": "application/json", "Cache-Control": "public, max-age=300",
    } });
  } catch {
    return unavailableResponse("database");
  }
}

export const GET = withTrafficMetrics("APPLICATIONS", listSupervisors);
