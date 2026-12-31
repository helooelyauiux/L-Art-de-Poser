import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'alaala-'));
process.env.DATA_DIR = dir;
process.env.PORT = '0';
let server, base;
before(async () => {
  ({ server } = await import('../server.js'));
  if (!server.listening) await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const call = async (path, method = 'GET', body, headers = {}) => {
  const res = await fetch(base + path, {
    method, body: body && JSON.stringify(body),
    headers: { ...(body && { 'Content-Type': 'application/json' }), ...headers },
  });
  const json = res.headers.get('content-type')?.includes('json');
  return { status: res.status, body: json ? await res.json() : await res.arrayBuffer() };
};

test('a shared strip can be opened by anyone with its id', async () => {
  const saved = await call('/api/strips', 'POST', { image: PNG, caption: 'us', shots: 4 });
  assert.equal(saved.status, 201);
  const { id, image } = saved.body.strip;
  assert.equal((await call(`/api/strips/${id}`)).body.strip.caption, 'us');
  assert.equal((await call(image)).status, 200);
  assert.equal((await call('/api/strips/aaaaaaaaaaaa')).status, 404);
  assert.equal((await call('/api/strips')).status, 404); // no listing
});

test('only the maker can pin to the wall; anyone can heart', async () => {
  const { strip, key } = (await call('/api/strips', 'POST', { image: PNG, shots: 2 })).body;
  assert.equal((await call('/api/wall')).body.strips.length, 0);
  assert.equal((await call(`/api/strips/${strip.id}`, 'PATCH', { key: 'guess', onWall: true })).status, 403);
  assert.equal((await call(`/api/strips/${strip.id}`, 'PATCH', { key, onWall: true })).body.strip.onWall, true);
  assert.equal((await call('/api/wall')).body.strips.length, 1);
  const heart = () => call(`/api/strips/${strip.id}/heart`, 'POST', { fan: 'visitor-1234' });
  assert.equal((await heart()).body.strip.hearts, 1);
  assert.equal((await heart()).body.strip.hearts, 0);
  await call(`/api/strips/${strip.id}`, 'PATCH', { key, onWall: false });
  assert.equal((await call('/api/wall')).body.strips.length, 0);
});

test('bad input is refused', async () => {
  assert.equal((await call('/api/strips', 'POST', { image: 'data:image/png;base64,aGVsbG8=' })).status, 400);
  assert.equal((await call('/api/strips', 'POST', { image: PNG }, { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await call('/..%2fserver.js')).status, 404);
  assert.equal((await call('/%E0%A4%A')).status, 400);
});
