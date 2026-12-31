// The stress profile isolates socket acceptance from Next.js work. Cluster
// hands sockets to exactly one worker, without HTTP caching or retries.
import cluster from "node:cluster";

if (!process.send || process.argv[2] !== "benchmark-child") {
  throw new Error("Use the guarded benchmark launcher.");
}
if (cluster.isPrimary) {
  cluster.schedulingPolicy = cluster.SCHED_RR;
  const worker = cluster.fork();
  let listenerPeakMiB = 0;
  function sample() {
    listenerPeakMiB = Math.max(listenerPeakMiB, Math.ceil(process.memoryUsage.rss() / 1048576));
  }
  setInterval(sample, 50).unref();
  worker.on("message", message => {
    sample();
    if (process.connected) process.send({ ...message, listenerPeakMiB });
  });
  process.on("message", action => {
    if (action === "reset") listenerPeakMiB = 0;
    if (worker.isConnected()) worker.send(action);
  });
  process.once("disconnect", () => worker.disconnect());
  worker.once("exit", code => {
    process.exitCode = code ?? 1;
    if (process.connected) process.disconnect();
  });
} else {
  await import("./reliability-server.mjs");
}
