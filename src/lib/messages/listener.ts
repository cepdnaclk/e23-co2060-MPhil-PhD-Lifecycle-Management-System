import { Client } from "pg";

const subscriptions = new Map<string, Set<() => void>>();
let connection: Promise<boolean> | undefined;
let retryAfter = 0;

function listenerUrl() {
  const configured = process.env.MESSAGING_LISTENER_DATABASE_URL;
  if (configured) return configured;
  try {
    const url = new URL(process.env.DATABASE_URL ?? "");
    if (["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return url.toString();
  } catch {
    return undefined;
  }
}

function connect() {
  const url = listenerUrl();
  if (!url || Date.now() < retryAfter) return Promise.resolve(false);
  if (connection) return connection;

  const client = new Client({ connectionString: url, connectionTimeoutMillis: 1_500, query_timeout: 1_500, keepAlive: true });
  const disconnect = () => {
    connection = undefined;
    retryAfter = Date.now() + 5_000;
  };
  client.on("error", () => { disconnect(); void client.end().catch(() => undefined); });
  client.on("end", disconnect);
  client.on("notification", ({ channel, payload }) => {
    if (channel !== "pgsms_messaging" || !payload) return;
    for (const wake of subscriptions.get(payload) ?? []) wake();
  });
  connection = client.connect()
    .then(() => client.query("LISTEN pgsms_messaging"))
    .then(() => true)
    .catch(() => { disconnect(); void client.end().catch(() => undefined); return false; });
  return connection;
}

export function watchMessagingChanges(userId: string, signal: AbortSignal) {
  const ready = connect();
  const listeners = subscriptions.get(userId) ?? new Set<() => void>();
  subscriptions.set(userId, listeners);
  let wake: () => void = () => undefined;
  const changed = new Promise<void>((resolve) => { wake = resolve; });
  listeners.add(wake);
  const wait = async () => {
    const listening = await ready;
    if (signal.aborted) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const end = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, listening ? 7_000 : 5_000);
    });
    signal.addEventListener("abort", wake, { once: true });
    try {
      await Promise.race([changed, end]);
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", wake);
    }
  };
  return {
    ready,
    wait,
    close() {
      listeners.delete(wake);
      if (!listeners.size) subscriptions.delete(userId);
    },
  };
}
