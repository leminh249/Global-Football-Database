// Real large-data E2E: runs against a live server + PostgreSQL, no mocks.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';

const MIB = 1024 * 1024;
const baseUrl = (process.env.E2E_BASE_URL || 'http://localhost:3001').replace(/\/$/, '');
const email = process.env.E2E_EMAIL || `e2e-${randomUUID()}@example.com`;
const password = process.env.E2E_PASSWORD || 'password123';
const worldId = `e2e-${randomUUID()}`;

let cookie = '';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function assertEq(actual, expected, label) {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

async function assertStatus(response, expected, label) {
  if (response.status !== expected) {
    throw new Error(`${label}: expected HTTP ${expected}, got ${response.status} (${await response.text()})`);
  }
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function sessionCookie(response) {
  const cookies = response.headers.getSetCookie();
  const session = cookies.find((value) => value.startsWith('gfd_session='));
  assert(session, `missing gfd_session cookie (set-cookie: ${JSON.stringify(cookies)})`);
  return session.split(';')[0];
}

async function authenticate() {
  const body = JSON.stringify({ email, password });
  const send = (path) => fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  });
  let response = await send('/api/auth/register');
  if (response.status === 409) response = await send('/api/auth/login');
  assert(
    response.status === 201 || response.status === 200,
    `auth failed for ${email}: ${response.status} ${await response.text()}`,
  );
  return sessionCookie(response);
}

function makeVersion(value) {
  const raw = Buffer.from(JSON.stringify(value), 'utf8');
  const body = gzipSync(raw);
  return { body, contentSha: sha256(body), stateSha: sha256(raw), rawBytes: raw.length };
}

// >= 80 MiB of structured clubs plus ~6 MiB of random hex, gzipped for transport.
function buildLargeVersion() {
  const target = 80 * MIB;
  const randomHex = randomBytes(3 * MIB).toString('hex');
  const head = '{"schemaVersion":4,"kind":"e2e-large-world","nonce":"';
  const mid = '","clubs":[';
  const tail = ']}';
  const club = '{"id":1,"name":"FC Padding United","city":"Repetopolis","rating":1337,"form":"WWWLL"},';
  const room = target - head.length - randomHex.length - mid.length - tail.length;
  assert(room > 0, '80 MiB target leaves no room for padding');
  const clubs = club.repeat(Math.floor(room / club.length) + 1).slice(0, -1);
  const raw = Buffer.from(head + randomHex + mid + clubs + tail, 'utf8');
  assert(raw.length >= target, `payload too small: ${raw.length} < ${target}`);
  const body = gzipSync(raw);
  return { body, contentSha: sha256(body), stateSha: sha256(raw), rawBytes: raw.length };
}

async function putWorld(id, version, guards = {}) {
  const params = new URLSearchParams({
    name: 'E2E Large World',
    seed: 'e2e-large-seed',
    seasonYear: '2026',
    currentWeek: '1',
    clubCount: '5000',
  });
  const headers = {
    cookie,
    'content-type': 'application/json',
    'x-world-encoding': 'gzip',
    'x-content-sha256': version.contentSha,
    'x-state-sha256': version.stateSha,
  };
  if (guards.base !== undefined) headers['x-base-revision'] = String(guards.base);
  if (guards.overwrite !== undefined) headers['x-overwrite-revision'] = String(guards.overwrite);
  return fetch(`${baseUrl}/api/worlds/${id}?${params}`, {
    method: 'PUT',
    headers,
    body: version.body,
  });
}

function getWorld(id, suffix = '') {
  return fetch(`${baseUrl}/api/worlds/${id}${suffix}`, { headers: { cookie } });
}

async function verifyDownload(response, expected, label) {
  await assertStatus(response, 200, `${label} download`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const contentSha = sha256(bytes);
  assertEq(contentSha, response.headers.get('x-world-content-sha256'), `${label} X-World-Content-SHA256`);
  assertEq(contentSha, expected.contentSha, `${label} received bytes match uploaded gzip`);
  const state = gunzipSync(bytes);
  const stateSha = sha256(state);
  assertEq(stateSha, response.headers.get('x-world-state-sha256'), `${label} X-World-State-SHA256`);
  assertEq(stateSha, expected.stateSha, `${label} state hash matches uploaded state`);
  assertEq(state.length, expected.rawBytes, `${label} uncompressed byte length`);
}

async function run() {
  cookie = await authenticate();
  console.log(`Authenticated as ${email}`);

  const v1 = buildLargeVersion();
  console.log(`v1: ${v1.rawBytes} bytes raw, ${v1.body.length} bytes gzip`);
  assert(v1.body.length <= 64 * MIB, `compressed body ${v1.body.length} exceeds 64 MiB`);
  const created = await putWorld(worldId, v1);
  await assertStatus(created, 201, 'large create');
  const createdSummary = await created.json();
  assertEq(createdSummary.id, worldId, 'created world id');
  assertEq(createdSummary.revision, 1, 'created revision');
  console.log('Step 1 OK: create 201, revision 1, gzip under 64 MiB');

  await verifyDownload(await getWorld(worldId), v1, 'v1');
  console.log('Step 2 OK: v1 bytes and state hashes verified');

  const v2 = makeVersion({ schemaVersion: 4, kind: 'e2e-large-world', revision: 2, note: 'week advanced' });
  const updated = await putWorld(worldId, v2, { base: 1 });
  await assertStatus(updated, 200, 'base-1 update');
  assertEq((await updated.json()).revision, 2, 'updated revision');
  const previous = await getWorld(worldId, '?version=previous');
  await assertStatus(previous, 200, 'previous download');
  assertEq(previous.headers.get('x-world-revision'), '1', 'previous revision header');
  assertEq(previous.headers.get('x-world-is-previous'), '1', 'previous flag header');
  await verifyDownload(previous, v1, 'previous');
  console.log('Step 3 OK: revision 2 and previous snapshot verified');

  const stale = await putWorld(worldId, makeVersion({ revision: 3 }), { base: 1 });
  await assertStatus(stale, 409, 'stale base update');
  const staleConflict = await stale.json();
  assert(staleConflict.world, 'stale base conflict must include world');
  assertEq(staleConflict.world.revision, 2, 'stale conflict world revision');

  const forced = await putWorld(worldId, makeVersion({ revision: 3, note: 'forced' }), { overwrite: 2 });
  await assertStatus(forced, 200, 'overwrite revision 2');
  assertEq((await forced.json()).revision, 3, 'forced revision');

  const staleOverwrite = await putWorld(worldId, makeVersion({ revision: 4 }), { overwrite: 2 });
  await assertStatus(staleOverwrite, 409, 'stale overwrite');
  console.log('Step 4 OK: stale base 409, overwrite 200, stale overwrite 409');

  const staleDelete = await fetch(`${baseUrl}/api/worlds/${worldId}`, {
    method: 'DELETE',
    headers: { cookie, 'x-expected-revision': '1' },
  });
  await assertStatus(staleDelete, 409, 'stale delete');
  assert((await staleDelete.json()).world, 'stale delete conflict must include world');

  const deleted = await fetch(`${baseUrl}/api/worlds/${worldId}`, {
    method: 'DELETE',
    headers: { cookie, 'x-expected-revision': '3' },
  });
  await assertStatus(deleted, 204, 'delete revision 3');
  const list = await fetch(`${baseUrl}/api/worlds`, { headers: { cookie } });
  await assertStatus(list, 200, 'world list');
  const { worlds } = await list.json();
  assert(!worlds.some((world) => world.id === worldId), 'deleted world still present in list');
  console.log('Step 5 OK: stale delete 409, delete 204, world removed from list');
}

try {
  await run();
  console.log('E2E OK');
} catch (error) {
  console.error(`E2E FAILED: ${error instanceof Error ? error.stack : String(error)}`);
  process.exitCode = 1;
}
