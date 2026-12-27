// Runs against a real database (DATABASE_URL, use the Neon dev branch). Cleans up its users.
const test = require('node:test');
const assert = require('node:assert');
const { createApp } = require('../app');
const { query } = require('../db');

const secret = 'y'.repeat(40);
let srv, base;
const emails = [];
test.before(() => { srv = createApp({ query, jwtSecret: secret }).listen(0); base = `http://127.0.0.1:${srv.address().port}`; });
test.after(async () => {
  for (const e of emails) await query('DELETE FROM users WHERE email=$1', [e]);
  srv.close();
  await query('SELECT 1');
  process.exit(0);
});
async function api(method, path, body, token) {
  const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) };
}
async function newUser() {
  const email = `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  emails.push(email);
  const r = await api('POST', '/api/auth/register', { email, password: 'correct-horse-1' });
  assert.strictEqual(r.status, 201);
  return { email, token: r.json.token };
}
const today = new Date().toISOString().slice(0, 10);

test('register, login, duplicate and wrong password', async () => {
  const u = await newUser();
  assert.strictEqual((await api('POST', '/api/auth/login', { email: u.email, password: 'correct-horse-1' })).status, 200);
  assert.strictEqual((await api('POST', '/api/auth/login', { email: u.email, password: 'wrong-password' })).status, 401);
  assert.strictEqual((await api('POST', '/api/auth/register', { email: u.email, password: 'correct-horse-1' })).status, 409);
});

test('full money flow: categories, transactions, budget, insights', async () => {
  const u = await newUser();
  const cats = (await api('GET', '/api/categories', null, u.token)).json;
  assert.strictEqual(cats.length, 6);
  const food = cats[0].id;
  assert.strictEqual((await api('POST', '/api/transactions', { type: 'income', amount_cents: 280000, occurred_on: today }, u.token)).status, 201);
  const t = await api('POST', '/api/transactions', { type: 'expense', amount_cents: 14200, category_id: food, occurred_on: today, note: 'סופר' }, u.token);
  assert.strictEqual(t.status, 201);
  assert.strictEqual((await api('PUT', '/api/budgets/' + food, { limit_cents: 10000 }, u.token)).status, 200);
  const ins = (await api('GET', '/api/insights', null, u.token)).json;
  assert.strictEqual(ins.income_cents, 280000);
  assert.strictEqual(ins.expense_cents, 14200);
  assert.strictEqual(ins.over_budget[0].over_cents, 4200);
  const upd = await api('PUT', '/api/transactions/' + t.json.id, { type: 'expense', amount_cents: 5000, category_id: food, occurred_on: today }, u.token);
  assert.strictEqual(upd.json.amount_cents, 5000);
  assert.strictEqual((await api('DELETE', '/api/transactions/' + t.json.id, null, u.token)).status, 204);
});

test('validation rejects bad input', async () => {
  const u = await newUser();
  const bad = [{ type: 'x', amount_cents: 1, occurred_on: today }, { type: 'expense', amount_cents: -5, occurred_on: today }, { type: 'expense', amount_cents: 1.5, occurred_on: today }, { type: 'expense', amount_cents: 5, occurred_on: '2026-02-31' }];
  for (const b of bad) assert.strictEqual((await api('POST', '/api/transactions', b, u.token)).status, 400);
});

test('tenant isolation: user B cannot see or touch user A data', async () => {
  const a = await newUser();
  const b = await newUser();
  const aCat = (await api('GET', '/api/categories', null, a.token)).json[0].id;
  const tx = (await api('POST', '/api/transactions', { type: 'expense', amount_cents: 100, category_id: aCat, occurred_on: today }, a.token)).json;
  const goal = (await api('POST', '/api/goals', { name: 'מחשב', target_cents: 500000 }, a.token)).json;
  const rec = (await api('POST', '/api/recurring', { name: 'שכר דירה', amount_cents: 100000, day_of_month: 1, category_id: aCat }, a.token)).json;
  assert.deepStrictEqual((await api('GET', '/api/transactions', null, b.token)).json, []);
  assert.deepStrictEqual((await api('GET', '/api/goals', null, b.token)).json, []);
  for (const [m, p, body] of [
    ['PUT', '/api/transactions/' + tx.id, { type: 'expense', amount_cents: 1, occurred_on: today }],
    ['DELETE', '/api/transactions/' + tx.id], ['DELETE', '/api/goals/' + goal.id],
    ['PUT', '/api/goals/' + goal.id, { name: 'x', target_cents: 1 }], ['DELETE', '/api/recurring/' + rec.id],
  ]) assert.strictEqual((await api(m, p, body, b.token)).status, 404, m + ' ' + p);
  // cannot attach own data to someone else's category
  assert.strictEqual((await api('POST', '/api/transactions', { type: 'expense', amount_cents: 1, category_id: aCat, occurred_on: today }, b.token)).status, 400);
  assert.strictEqual((await api('PUT', '/api/budgets/' + aCat, { limit_cents: 1 }, b.token)).status, 400);
  assert.strictEqual((await api('GET', '/api/goals', null, a.token)).json.length, 1);
});

test('recurring expense is applied once per month', async () => {
  const u = await newUser();
  await api('POST', '/api/recurring', { name: 'מנוי', amount_cents: 2000, day_of_month: 1 }, u.token);
  const first = (await api('GET', '/api/transactions', null, u.token)).json;
  const second = (await api('GET', '/api/transactions', null, u.token)).json;
  await api('GET', '/api/insights', null, u.token);
  const third = (await api('GET', '/api/transactions', null, u.token)).json;
  assert.strictEqual(first.length, 1);
  assert.strictEqual(second.length, 1);
  assert.strictEqual(third.length, 1);
});

test('monthly savings goal and money saved this month', async () => {
  const u = await newUser();
  const other = await newUser();
  const base = { theme: 'system', notify_budget: true, notify_daily: false, notify_recurring: true };
  assert.strictEqual((await api('PUT', '/api/settings', { ...base, monthly_savings_cents: 100000 }, u.token)).json.monthly_savings_cents, 100000);
  assert.strictEqual((await api('PUT', '/api/settings', base, u.token)).json.monthly_savings_cents, 100000, 'omitted keeps the value');
  assert.strictEqual((await api('PUT', '/api/settings', { ...base, monthly_savings_cents: -1 }, u.token)).status, 400);
  const g = (await api('POST', '/api/goals', { name: 'g', target_cents: 500000, saved_cents: 10000 }, u.token)).json;
  const put = (saved, token) => api('PUT', '/api/goals/' + g.id, { name: 'g', target_cents: 500000, saved_cents: saved }, token);
  assert.strictEqual((await api('GET', '/api/insights', null, u.token)).json.saved_cents, 0, 'starting balance is not this month');
  assert.strictEqual((await put(75000, u.token)).status, 200);
  assert.strictEqual((await put(65000, u.token)).json.saved_cents, 65000);
  assert.strictEqual((await put(1, other.token)).status, 404);
  assert.strictEqual((await api('GET', '/api/insights', null, u.token)).json.saved_cents, 55000);
  assert.strictEqual((await api('GET', '/api/insights', null, other.token)).json.saved_cents, 0);
  assert.strictEqual((await api('PUT', '/api/settings', { ...base, monthly_savings_cents: null }, u.token)).json.monthly_savings_cents, null);
});

test('alerts follow the data, the preferences and the owner', async () => {
  const u = await newUser();
  const other = await newUser();
  await api('GET', '/api/settings', null, u.token);
  await api('POST', '/api/transactions', { type: 'income', amount_cents: 100000, occurred_on: today }, u.token);
  await api('POST', '/api/transactions', { type: 'expense', amount_cents: 85000, occurred_on: today }, u.token);
  const g = (await api('POST', '/api/goals', { name: 'g', target_cents: 500000 }, u.token)).json;
  await api('PUT', '/api/goals/' + g.id, { name: 'g', target_cents: 500000, saved_cents: 20000 }, u.token);
  const types = (await api('GET', '/api/alerts', null, u.token)).json.map((a) => a.type).sort();
  assert.deepStrictEqual(types, ['budget_near', 'savings_up']);
  assert.deepStrictEqual((await api('GET', '/api/alerts', null, other.token)).json, []);
  assert.strictEqual((await api('GET', '/api/alerts')).status, 401);
  const base = { theme: 'system', notify_budget: false, notify_daily: false, notify_recurring: true };
  const s = await api('PUT', '/api/settings', { ...base, notify_savings: false }, u.token);
  assert.strictEqual(s.json.notify_savings, false);
  assert.strictEqual(s.json.notify_spending, true);
  assert.strictEqual((await api('PUT', '/api/settings', base, u.token)).json.notify_savings, false, 'omitted keeps the value');
  assert.strictEqual((await api('PUT', '/api/settings', { ...base, notify_savings: 'yes' }, u.token)).status, 400);
  assert.deepStrictEqual((await api('GET', '/api/alerts', null, u.token)).json, []);
});

test('challenges: progress, points once per week, owner only', async () => {
  const u = await newUser();
  const other = await newUser();
  const get = async (token) => (await api('GET', '/api/challenges', null, token)).json;
  assert.strictEqual((await get(u.token)).points, 0);
  const g = (await api('POST', '/api/goals', { name: 'g', target_cents: 500000 }, u.token)).json;
  await api('PUT', '/api/goals/' + g.id, { name: 'g', target_cents: 500000, saved_cents: 15000 }, u.token);
  assert.strictEqual((await api('PUT', '/api/challenges/checkin', { done: true }, u.token)).status, 204);
  assert.strictEqual((await api('PUT', '/api/challenges/checkin', { done: true }, u.token)).status, 204);
  assert.strictEqual((await api('PUT', '/api/challenges/checkin', { done: 'yes' }, u.token)).status, 400);
  const first = await get(u.token);
  assert.deepStrictEqual(first.new, ['save_extra']);
  assert.strictEqual(first.points, 100);
  assert.strictEqual(first.checked_today, true);
  assert.strictEqual(first.challenges.find((c) => c.id === 'no_delivery').progress, 1);
  assert.strictEqual(first.medals[0].earned, true);
  const again = await get(u.token);
  assert.deepStrictEqual([again.new, again.points], [[], 100]);
  const o = await get(other.token);
  assert.deepStrictEqual([o.points, o.checked_today], [0, false]);
  await api('PUT', '/api/challenges/checkin', { done: false }, u.token);
  assert.strictEqual((await get(u.token)).checked_today, false);
  assert.strictEqual((await api('GET', '/api/challenges')).status, 401);
});

test('settings and delete account removes data', async () => {
  const u = await newUser();
  assert.strictEqual((await api('GET', '/api/settings', null, u.token)).json.theme, 'system');
  const s = await api('PUT', '/api/settings', { theme: 'dark', notify_budget: true, notify_daily: true, notify_recurring: false }, u.token);
  assert.strictEqual(s.json.theme, 'dark');
  assert.strictEqual((await api('PUT', '/api/settings', { theme: 'pink', notify_budget: true, notify_daily: true, notify_recurring: false }, u.token)).status, 400);
  assert.strictEqual((await api('POST', '/api/push-token', { token: 'ExponentPushToken[test]' }, u.token)).status, 204);
  await api('POST', '/api/goals', { name: 'g', target_cents: 100 }, u.token);
  assert.strictEqual((await api('DELETE', '/api/auth/me', null, u.token)).status, 204);
  const left = await query('SELECT (SELECT count(*) FROM goals g JOIN users x ON x.id=g.user_id WHERE x.email=$1) AS c', [u.email]);
  assert.strictEqual(Number(left.rows[0].c), 0);
});
