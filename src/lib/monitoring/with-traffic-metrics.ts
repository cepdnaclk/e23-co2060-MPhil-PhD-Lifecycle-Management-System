import { after } from "next/server";

import type { TrafficGroup } from "./traffic-contract";
import { isTrafficMonitoringEnabled, recordTrafficResponse } from "./traffic-store";

const MAX_WRITES_IN_FLIGHT = 2;
const MAX_PENDING_WRITES = 8;
const WARNING_INTERVAL_MS = 60_000;
const pendingWrites: Array<() => void> = [];
let writesInFlight = 0;
let lastWarningAt = -Infinity;

function warnDroppedObservation() {
  const now = Date.now();
  if (now - lastWarningAt < WARNING_INTERVAL_MS) return;
  lastWarningAt = now;
  console.warn("Traffic monitoring dropped an observation.");
}

export function withTrafficMetrics<Handler extends (...args: never[]) => Promise<Response>>(
  group: TrafficGroup,
  handler: Handler,
): Handler {
  // Preserve the original Next.js handler signature, including withAuth overloads.
  return (async (...args: Parameters<Handler>) => {
    if (!isTrafficMonitoringEnabled()) return handler(...args);

    const start = performance.now();
    const response = await handler(...args);
    const durationMs = performance.now() - start;
    const { status } = response;
    const completedAt = Date.now();

    try {
      after(async () => {
        if (writesInFlight >= MAX_WRITES_IN_FLIGHT) {
          if (pendingWrites.length >= MAX_PENDING_WRITES) {
            warnDroppedObservation();
            return;
          }
          await new Promise<void>((resume) => pendingWrites.push(resume));
        } else {
          writesInFlight += 1;
        }

        try {
          await recordTrafficResponse(group, status, durationMs, completedAt);
        } catch {
          warnDroppedObservation();
        } finally {
          const nextWrite = pendingWrites.shift();
          if (nextWrite) {
            nextWrite();
          } else {
            writesInFlight -= 1;
          }
        }
      });
    } catch {
      warnDroppedObservation();
    }

    return response;
  }) as Handler;
}
