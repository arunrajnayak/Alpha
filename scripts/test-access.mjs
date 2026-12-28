// Run against a disposable, locally configured database and a running dev server.
// The final assertions deliberately consume the PIN attempt allowance.
import assert from 'node:assert/strict';

const origin = 'http://localhost:' + Number(process.env.PORT || '3000');
const pin = process.env.TEST_PIN;
assert.match(pin ?? '', /^\d{6}$/);
const request = (path, options) => fetch(origin + path, { redirect: 'manual', ...options });
const post = (op, data = {}, cookie = '') => request('/api/access', {
  method: 'POST', headers: { origin, cookie, 'content-type': 'application/json' },
  body: JSON.stringify({ op, ...data }),
});

async function expectPrivacy(path, headers = {}) {
  const response = await request(path, { headers });
  assert.equal(response.status, 200, path);
  const html = await response.text();
  assert.match(html, /data-privacy="masked"/, path);
  assert.doesNotMatch(html, /<input[^>]*id="pin"/, path);
  assert.equal((await request(path, { method: 'POST' })).status, 401, path);
}
for (const path of ['/', '/dashboard', '/trades', '/settings', '/portfolio', '/snapshots?view=weekly', '/market', '/screener', '/exits']) {
  await expectPrivacy(path);
}
assert.equal((await request('/db')).status, 307);
assert.equal((await request('/api/stream/authorize')).status, 401);
assert.equal((await request('/api/import', { method: 'POST' })).status, 401);
assert.equal((await request('/unlock', { method: 'POST' })).status, 401);
assert.equal((await post('register')).status, 403);
assert.equal((await post('pin', { pin: '000' })).status, 400);
const login = await post('pin', { pin });
assert.equal(login.status, 200);
const raw = login.headers.get('set-cookie');
assert.match(raw, /HttpOnly/i);
assert.match(raw, /SameSite=Strict/i);
const cookie = raw.split(';')[0];
assert.equal((await post('register', {}, cookie)).status, 200);
assert.equal((await post('lock', {}, cookie)).status, 200);
assert.equal((await post('register', {}, cookie)).status, 403);
await expectPrivacy('/dashboard', { cookie });
const wrong = pin === '111111' ? '222222' : '111111';
for (let i = 0; i < 5; i++) assert.equal((await post('pin', { pin: wrong })).status, 401);
assert.equal((await post('pin', { pin })).status, 429);
console.log('Access checks passed');
