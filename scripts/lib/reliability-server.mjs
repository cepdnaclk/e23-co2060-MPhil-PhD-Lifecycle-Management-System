// Private child of reliability-benchmark.mjs. Never bind to an external interface.
import { createServer } from "node:http";
import { once } from "node:events";
import { monitorEventLoopDelay } from "node:perf_hooks";
import next from "next";

if (!process.send || process.argv[2] !== "benchmark-child") {
  throw new Error("Use the guarded benchmark launcher.");
}
const app = next({ dev: false, hostname: "127.0.0.1" });
const server = createServer(app.getRequestHandler());
const delay = monitorEventLoopDelay({ resolution: 10 });
let sockets = 0;
let pending = 0;
let stats;
let cpu;
let start;
function reset() {
  stats = { accepted: 0, received: 0, finished: 0, peakSockets: sockets, peakHandlers: pending,
    serverPeakMiB: 0 };
  delay.reset();
  cpu = process.cpuUsage();
  start = performance.now();
  sample();
}
function sample() {
  stats.serverPeakMiB = Math.max(stats.serverPeakMiB, Math.ceil(process.memoryUsage.rss() / 1048576));
}
function snapshot() {
  sample();
  const usage = process.cpuUsage(cpu);
  const elapsed = performance.now() - start;
  return { ...stats, sockets, pending, serverMaxLagMs: Math.round(delay.max / 1e6),
    serverCpuCores: +((usage.user + usage.system) / 1000 / elapsed).toFixed(2) };
}
server.on("connection", socket => {
  stats.accepted++;
  stats.peakSockets = Math.max(stats.peakSockets, ++sockets);
  socket.once("close", () => { sockets--; });
});
server.prependListener("request", (_req, res) => {
  stats.received++;
  stats.peakHandlers = Math.max(stats.peakHandlers, ++pending);
  res.once("finish", () => { stats.finished++; });
  res.once("close", () => { pending--; });
});
process.once("disconnect", async () => {
  server.close();
  server.closeAllConnections();
  delay.disable();
  await app.close();
});
await app.prepare();
reset();
delay.enable();
setInterval(sample, 50).unref();
if (["concurrent", "concurrent-listener"].includes(process.argv[3])) server.keepAliveTimeout = 60_000;
server.listen({ port: 0, host: "127.0.0.1", backlog: process.argv[3] === "ramp" ? 2048 : undefined });
await once(server, "listening");
process.on("message", action => {
  if (action === "reset") reset();
  process.send(snapshot());
});
process.send({ port: server.address().port });
