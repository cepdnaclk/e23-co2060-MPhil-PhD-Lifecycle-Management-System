import assert from 'node:assert/strict';

const origin = new URL(process.env.RELEASE_APP_URL || 'invalid');
assert.equal(origin.protocol, 'https:', 'Production smoke target must use HTTPS.');
assert.equal(origin.pathname, '/', 'RELEASE_APP_URL must be the application origin.');
assert.ok(!origin.username && !origin.password && !origin.search && !origin.hash, 'Use a clean application origin.');

async function request(path) {
  const url = new URL(path, origin);
  const response = await fetch(url, {
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
    headers: { 'Cache-Control': 'no-cache' },
  });
  assert.equal(response.status, 200, `${path} did not return HTTP 200.`);
  return response;
}

for (const route of ['/', '/login', '/apply']) {
  const response = await request(route);
  assert.match(response.headers.get('content-type') || '', /text\/html/);
  await response.body?.cancel();
  console.log(`Smoke OK: ${route}`);
}
const response = await request(`/api/public/supervisors?releaseSmoke=${Date.now()}`);
const json = await response.json();
assert.ok(Array.isArray(json.supervisors), 'Supervisor API did not return the expected database-backed list.');
console.log('Smoke OK: database-backed supervisor API');
