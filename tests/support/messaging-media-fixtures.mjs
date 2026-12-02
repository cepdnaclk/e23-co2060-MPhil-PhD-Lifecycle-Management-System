import { createHash, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";

const [certificate, key] = process.argv.slice(2);
if (!certificate || !key) throw new Error("Pass the local HTTPS certificate and key paths.");

const bucket = "pgsms-messaging-fixture";
const objects = new Map();
const objectPrefix = `/storage/v1/object/${bucket}`;
const objectPath = /^threads\/[0-9a-f-]{36}\/[0-9a-f-]{36}$/;
const maxBytes = 4 * 1024 * 1024;

function json(response, status, data) {
  response.writeHead(status, { "Content-Type": "application/json" });
  response.end(JSON.stringify(data));
}

async function readBytes(request, limit) {
  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > limit) throw new Error("Synthetic request exceeds the fixture limit.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const storage = createHttpServer(async (request, response) => {
  if (request.headers.authorization !== "Bearer local-messaging-fixture-storage") return json(response, 401, { message: "Unauthorized" });
  try {
    if (request.method === "GET" && request.url === `/storage/v1/bucket/${bucket}`) {
      return json(response, 200, { id: bucket, name: bucket, public: false });
    }
    if (request.method === "DELETE" && request.url === objectPrefix) {
      const { prefixes } = JSON.parse(await readBytes(request, 24 * 1024));
      if (!Array.isArray(prefixes) || !prefixes.every((path) => typeof path === "string" && objectPath.test(path))) {
        return json(response, 400, { message: "Invalid fixture paths" });
      }
      for (const path of prefixes) objects.delete(path);
      return json(response, 200, prefixes.map((name) => ({ name })));
    }
    const path = request.url?.startsWith(`${objectPrefix}/`) ? request.url.slice(objectPrefix.length + 1) : "";
    if (!objectPath.test(path)) return json(response, 404, { message: "Not found" });
    if (request.method === "POST") {
      if (objects.has(path) || !request.headers["content-type"]) return json(response, 409, { message: "Cannot store fixture" });
      objects.set(path, { bytes: await readBytes(request, maxBytes), type: request.headers["content-type"] });
      return json(response, 200, { Id: path, Key: `${bucket}/${path}` });
    }
    const object = request.method === "GET" ? objects.get(path) : undefined;
    if (!object) return json(response, 404, { message: "Not found" });
    response.writeHead(200, { "Content-Type": object.type, "Content-Length": object.bytes.length });
    response.end(object.bytes);
  } catch {
    if (!response.headersSent) json(response, 400, { message: "Invalid fixture request" });
  }
});

const scanner = createHttpsServer({ cert: readFileSync(certificate), key: readFileSync(key) }, async (request, response) => {
  if (request.method !== "POST" || request.url !== "/scan") return json(response, 404, { message: "Not found" });
  if (request.headers.authorization !== "Bearer local-messaging-fixture-scanner") return json(response, 401, { message: "Unauthorized" });
  try {
    const bytes = await readBytes(request, maxBytes);
    const suppliedDigest = Buffer.from(String(request.headers["x-content-sha256"] ?? ""), "hex");
    const digest = createHash("sha256").update(bytes).digest();
    if (!bytes.length || suppliedDigest.length !== digest.length || !timingSafeEqual(suppliedDigest, digest)) {
      return json(response, 400, { message: "Invalid fixture checksum" });
    }
    const name = decodeURIComponent(String(request.headers["x-file-name"] ?? ""));
    json(response, 200, { clean: Boolean(name) && !name.startsWith("scanner-rejected-") });
  } catch {
    if (!response.headersSent) json(response, 400, { message: "Invalid fixture request" });
  }
});

storage.listen(3221, "127.0.0.1", () => console.log("Private storage fixture ready on 127.0.0.1:3221"));
scanner.listen(3222, "127.0.0.1", () => console.log("HTTPS scanner fixture ready on 127.0.0.1:3222"));
