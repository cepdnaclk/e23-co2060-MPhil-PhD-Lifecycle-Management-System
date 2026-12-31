import { once } from "node:events";
import { createServer } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { createCohort } from "../../scripts/lib/reliability-cohort.mjs";

describe("isolated directory benchmark", () => {
  let server;
  let cohort;

  async function listen(handler) {
    server = createServer(handler);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    cohort = createCohort(server.address().port, () => new Promise((resolve, reject) => {
      server.getConnections((error, sockets) => error ? reject(error) : resolve({ sockets }));
    }));
  }

  afterEach(async () => {
    cohort?.close();
    if (server?.listening) {
      const closed = once(server, "close");
      server.close();
      server.closeAllConnections();
      await closed;
    }
  });

  it("issues every request on a distinct socket before any response, then reuses those sockets", async () => {
    // More users than the handshake batch. A hidden HTTP concurrency cap would time out.
    const users = 70;
    const pending = [];
    const paths = new Set();
    await listen((req, res) => {
      paths.add(req.url);
      pending.push(res);
      if (pending.length === users) {
        for (const response of pending.splice(0)) {
          response.writeHead(200, { "Content-Type": "text/plain" }).end("ready");
        }
      }
    });
    const ports = new Set();
    for (const wave of [1, 2]) {
      const { addedSockets } = await cohort.prepare(users);
      expect(addedSockets).toBe(wave === 1 ? users : 0);
      const writes = [];
      const endBy = performance.now() + 4000;
      await Promise.all(Array.from({ length: users }, () =>
        cohort.lookup("ready", endBy, port => {
          ports.add(port);
          writes.push(port);
        })));
      expect(new Set(writes).size).toBe(users);
      expect(ports.size).toBe(users);
      expect(paths).toEqual(new Set(["/api/public/supervisors"]));
    }
  });

  it.each([[503, "HTTP_503"], [200, "BODY_MISMATCH"]])(
    "reports a %i response with unexpected content once without retry", async (status, code) => {
      let received = 0;
      await listen((_req, res) => {
        received++;
        res.writeHead(status).end("different");
      });
      await cohort.prepare(1);
      await expect(cohort.lookup("expected", performance.now() + 2000, () => {}))
        .rejects.toMatchObject({ code });
      expect(received).toBe(1);
    },
  );

  it("interrupts a stalled read at the shared wave deadline", async () => {
    await listen(() => {});
    await cohort.prepare(1);
    await expect(cohort.lookup("expected", performance.now() + 100, () => {}))
      .rejects.toMatchObject({ code: "DEADLINE" });
  });

  it("refuses a cohort above the test ceiling before opening a socket", async () => {
    await listen(() => {});
    await expect(cohort.prepare(10001)).rejects.toThrow("Invalid cohort");
  });
});
