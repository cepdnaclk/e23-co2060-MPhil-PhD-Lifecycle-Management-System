// Run in a clean disposable build with synthetic records. No remote target or writes.
import { fork } from "node:child_process";
import { channel } from "node:diagnostics_channel";
import { existsSync } from "node:fs";
import { freemem } from "node:os";
import pg from "pg";
import { createCohort } from "./lib/reliability-cohort.mjs";

const url = new URL(process.env.DATABASE_URL ?? "about:blank");
const burst = [[100, 500], [250, 750], [500, 1000], [1000, 2000]];
const waves = [500, 500, 1000, 1000, 2500, 5000, 10000].map(n => [n, n]);
const profiles = {
  baseline: [[10, 200], [100, 500]],
  stress: burst, // Dedicated acceptor, one Next.js worker.
  direct: burst, // Control with the Next.js worker also accepting connections.
  ramp: burst,   // Direct control with backlog 2048.
  concurrent: waves,
  "concurrent-listener": waves,
  population: [[10000, 10000]],
  spike: [[5, 50], [100, 500], [5, 50]],
  soak: Array.from({ length: 30 }, () => [10, 500]),
};
const profile = process.argv[2] ?? "baseline";
if (!Object.hasOwn(profiles, profile) || url.protocol !== "postgresql:" ||
    url.hostname !== "127.0.0.1" || url.pathname !== "/pglms_ci" ||
    [...url.searchParams.keys()].some(k => !["schema", "connection_limit", "pool_timeout", "connect_timeout"].includes(k)) ||
    [".env", ".env.local", ".env.production", ".env.production.local"].some(f => existsSync(f))) {
  throw new Error("Use a clean synthetic build, loopback pglms_ci and a documented profile.");
}
process.env.TRAFFIC_MONITORING_ENABLED = "false";
process.env.NODE_ENV = "production";
const sql = new pg.Client({ connectionString: url.href, statement_timeout: 2000 });
await sql.connect();
// The generator must never occupy the event loop that accepts its connections.
const dedicated = profile === "stress" || profile === "concurrent-listener";
const entry = dedicated ? "./lib/reliability-listener.mjs" : "./lib/reliability-server.mjs";
const server = fork(new URL(entry, import.meta.url), ["benchmark-child", profile],
  { execArgv: [], windowsHide: true });
function exchange(action) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(failed, 60_000);
    function cleanup() {
      clearTimeout(timer);
      server.off("message", received);
      server.off("exit", failed);
      server.off("error", failed);
    }
    function failed() {
      cleanup();
      reject(new Error("Benchmark server unavailable."));
    }
    function received(message) {
      cleanup();
      resolve(message);
    }
    server.once("message", received);
    server.once("exit", failed);
    server.once("error", failed);
    if (action) server.send(action);
  });
}
let endpoint;
let opened = 0;
let refused = 0;
channel("undici:client:beforeConnect").subscribe(() => { opened++; });
channel("undici:client:connectError").subscribe(({ error }) => { if (error.code === "ECONNREFUSED") refused++; });
let expectedRows;
let cohort;
let expectedBody;
async function request() {
  const response = await fetch(endpoint, {
    signal: AbortSignal.timeout(10000), redirect: "error",
    ...(cohort && { headers: { connection: "close" } }),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw Object.assign(new Error("HTTP failure"), { code: "HTTP_" + response.status });
  }
  const bytes = await response.text();
  const body = JSON.parse(bytes);
  if (!expectedBody) expectedBody = bytes;
  if (!Array.isArray(body.supervisors) || body.supervisors.length === 0 ||
      (expectedRows && body.supervisors.length !== expectedRows)) {
    throw new Error("Expected synthetic supervisor rows.");
  }
  return body.supervisors.length;
}
function percentiles(times) {
  times.sort((a, b) => a - b);
  return [50, 95, 99].map(p => Number(times[Math.ceil(times.length * p / 100) - 1]?.toFixed(2)));
}
async function run(concurrency, requests) {
  const setup = cohort ? await cohort.prepare(concurrency) : {};
  const before = await exchange("reset");
  if (cohort && before.sockets !== concurrency) throw new Error("Cohort not ready");
  const sockets = new Set();
  let issued = 0;
  let peakIssued = 0;
  let lastWriteMs = 0;
  opened = 0;
  refused = 0;
  const times = [];
  let errors = 0;
  const failures = new Map();
  let index = 0;
  let peakRss = process.memoryUsage.rss();
  const cpu = process.cpuUsage();
  const start = performance.now();
  let active = 0;
  let peakActive = 0;
  const paced = profile === "population";
  // One directory lookup per virtual user, arrivals evenly spread over 30 seconds.
  // Limit outstanding requests and include any queue delay in the reported latency.
  const workers = paced ? 250 : concurrency;
  await Promise.all(Array.from({ length: workers }, async () => {
    while (index < requests) {
      const sequence = index++;
      const began = paced ? start + 30000 * sequence / requests : cohort ? start : performance.now();
      const delay = began - performance.now();
      if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
      peakActive = Math.max(peakActive, ++active);
      let sent = false;
      try {
        if (cohort) {
          await cohort.lookup(expectedBody, start + 10000, localPort => {
            sockets.add(localPort);
            sent = true;
            lastWriteMs = Math.round(performance.now() - start);
            peakIssued = Math.max(peakIssued, ++issued);
          });
        } else await request();
      } catch (error) {
        errors++;
        const code = error.cause?.code ?? error.code ?? error.name;
        failures.set(code, (failures.get(code) ?? 0) + 1);
      }
      if (sent) issued--;
      active--;
      times.push(performance.now() - began);
      if (times.length % 25 === 0) peakRss = Math.max(peakRss, process.memoryUsage.rss());
    }
  }));
  const elapsed = performance.now() - start;
  const usage = process.cpuUsage(cpu);
  const observed = await exchange("snapshot");
  const clientPeakMiB = Math.ceil(Math.max(peakRss, process.memoryUsage.rss()) / 1048576);
  const totalPeakMiB = clientPeakMiB + observed.serverPeakMiB + (observed.listenerPeakMiB ?? 0);
  const freeMiB = Math.floor(freemem() / 1048576);
  const failedChecks = [];
  if (errors || refused) failedChecks.push("request");
  if (cohort && (sockets.size !== concurrency || peakIssued !== concurrency ||
    observed.accepted !== 0 || observed.sockets !== concurrency)) failedChecks.push("concurrency");
  if (observed.received !== requests || observed.finished !== requests || observed.pending !== 0) {
    failedChecks.push("http-counts");
  }
  if (totalPeakMiB > 1536) failedChecks.push("rss");
  if (freeMiB < 1024) failedChecks.push("free-memory");
  console.log(JSON.stringify({
    ...(paced ? { virtualUsers: concurrency, socketBudget: workers } : { concurrency }),
    peakActive, requests, errors, failures: Object.fromEntries(failures), p50p95p99Ms: percentiles(times),
    rps: Math.round(requests * 1000 / elapsed),
    clientCpuCores: Number(((usage.user + usage.system) / 1000 / elapsed).toFixed(2)),
    clientPeakMiB, totalPeakMiB, freeMiB, failedChecks,
    ...(cohort ? { ...setup, distinctSockets: sockets.size, peakIssued, lastWriteMs } : { opened, refused }), ...observed,
  }));
  return failedChecks.length === 0;
}
try {
  const { port } = await exchange();
  endpoint = "http://127.0.0.1:" + port + "/api/public/supervisors";
  if (profiles[profile] === waves) cohort = createCohort(port, exchange);
  const rows = await request();
  expectedRows = rows;
  const timings = [];
  for (let i = 0; i < 100; i++) {
    const start = performance.now();
    await sql.query(`SELECT s.id, s.specialization, u."displayName" FROM supervisors s JOIN users u ON s."userId"=u.id WHERE u."isActive" AND u.role='SUPERVISOR' ORDER BY u."displayName"`);
    timings.push(performance.now() - start);
  }
  console.log(JSON.stringify({ profile, rows, directSqlP50p95p99Ms: percentiles(timings) }));
  for (const [concurrency, requests] of profiles[profile]) {
    if (!(await run(concurrency, requests))) {
      console.error("Stop threshold exceeded.");
      process.exitCode = 1;
      break;
    }
  }
} finally {
  cohort?.close();
  if (server.connected) server.disconnect();
  await sql.end();
}
