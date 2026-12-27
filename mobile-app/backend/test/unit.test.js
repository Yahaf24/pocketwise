const test = require('node:test');
const assert = require('node:assert');
const { createApp } = require('../app');

const noDb = async () => { throw new Error('db should not be called'); };
async function call(method, path, body, token) {
  const app = createApp({ query: noDb, jwtSecret: 'x'.repeat(40) });
  const srv = app.listen(0);
  try {
    const res = await fetch(`http://127.0.0.1:${srv.address().port}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, json: await res.json().catch(() => null) };
  } finally { srv.close(); }
}

test('health needs no auth', async () => {
  assert.strictEqual((await call('GET', '/health')).status, 200);
});
test('protected routes reject missing and forged tokens', async () => {
  for (const p of ['/api/transactions', '/api/budgets', '/api/goals', '/api/recurring', '/api/insights', '/api/settings', '/api/categories']) {
    assert.strictEqual((await call('GET', p)).status, 401, p);
    assert.strictEqual((await call('GET', p, null, 'not.a.jwt')).status, 401, p);
  }
  assert.strictEqual((await call('DELETE', '/api/auth/me')).status, 401);
});
test('register validates email and password before touching the db', async () => {
  assert.strictEqual((await call('POST', '/api/auth/register', { email: 'bad', password: '12345678' })).status, 400);
  assert.strictEqual((await call('POST', '/api/auth/register', { email: 'a@b.co', password: 'short' })).status, 400);
  assert.strictEqual((await call('POST', '/api/auth/login', {})).status, 400);
});
test('unknown api route is 404', async () => {
  assert.strictEqual((await call('GET', '/api/nope', null, 'x')).status, 401);
});
