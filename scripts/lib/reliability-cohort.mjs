import { Agent, get } from "node:http";
import { connect } from "node:net";
import { once } from "node:events";
import { freemem } from "node:os";
import { setTimeout as sleep } from "node:timers/promises";

// Open a bounded number of TCP handshakes at a time, then release ALL users.
// No HTTP warmups, retries, or request queue during a measured wave.
export function createCohort(port, exchange) {
  const spare = [];
  const live = new Set();
  const agent = new Agent({ keepAlive: true, maxSockets: 10000, maxFreeSockets: 10000 });
  agent.createConnection = () => {
    const socket = spare.pop();
    if (!socket || socket.destroyed) throw new Error("Missing established connection");
    return socket;
  };
  const target = { host: "127.0.0.1", port, path: "/api/public/supervisors", agent };

  async function open() {
    const socket = connect(port, "127.0.0.1");
    live.add(socket);
    socket.once("close", () => live.delete(socket));
    // Idle connection loss is checked against both endpoints before each wave.
    socket.on("error", () => {});
    await once(socket, "connect", { signal: AbortSignal.timeout(5000) });
    spare.push(socket);
  }

  async function prepare(count) {
    const start = performance.now();
    const initial = live.size;
    if (count < initial || count > 10000) throw new Error("Invalid cohort");
    for (let size = initial; size < count; size += 64) {
      if (freemem() < 1024 ** 3) throw new Error("Insufficient free memory");
      const goal = Math.min(count, size + 64);
      await Promise.all(Array.from({ length: goal - size }, open));
      // A connect event alone doesn't establish that Node drained the listen queue.
      const deadline = performance.now() + 5000;
      while ((await exchange("snapshot")).sockets !== goal) {
        if (performance.now() >= deadline || live.size !== goal) throw new Error("Socket count mismatch");
        await sleep(5);
      }
    }
    return { addedSockets: count - initial, setupMs: Math.round(performance.now() - start) };
  }

  function lookup(expected, endBy, onWrite) {
    return new Promise((resolve, reject) => {
      const failure = code => Object.assign(new Error(code), { code });
      const request = get(target, response => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", chunk => { body += chunk; });
        response.once("error", reject);
        response.once("end", () => {
          if (response.statusCode !== 200) reject(failure("HTTP_" + response.statusCode));
          else if (body !== expected) reject(failure("BODY_MISMATCH"));
          else if (performance.now() > endBy) reject(failure("DEADLINE"));
          else resolve();
        });
      });
      request.once("finish", () => onWrite(request.socket.localPort));
      const timer = setTimeout(() => request.destroy(failure("DEADLINE")), Math.max(1, endBy - performance.now()));
      request.once("close", () => clearTimeout(timer));
      request.once("error", reject);
    });
  }

  function close() {
    agent.destroy();
    for (const socket of live) socket.destroy();
  }
  return { prepare, lookup, close };
}
