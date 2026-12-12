// Run as a supervised process, separate from the daily maintenance job.
import { setTimeout as sleep } from "node:timers/promises";

const url = new URL("/api/cron/calendar", process.env.APP_BASE_URL);
const secret = process.env.CRON_SECRET?.trim();
if (!secret || Buffer.byteLength(secret) < 32 || (url.protocol !== "https:" &&
    !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)))) {
  throw new Error("Configure a secure APP_BASE_URL and a CRON_SECRET of at least 32 bytes.");
}
do {
  try {
    const response = await fetch(url, {
      method: "POST", redirect: "error", headers: { Authorization: "Bearer " + secret }, signal: AbortSignal.timeout(55_000),
    });
    if (!response.ok) throw new Error("HTTP " + response.status);
    const result = await response.json();
    console.log(new Date().toISOString(), result);
    if (result.more) continue;
    if (process.argv.includes("--once")) break;
    await sleep(60_000 - Date.now() % 60_000);
  } catch (error) {
    console.error("Calendar reminder tick failed.", error instanceof Error ? error.message : "Request failed");
    if (process.argv.includes("--once")) { process.exitCode = 1; break; }
    await sleep(15_000);
  }
} while (true);
