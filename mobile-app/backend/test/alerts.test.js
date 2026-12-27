const test = require('node:test');
const assert = require('node:assert');
const { buildAlerts } = require('../alerts');

const prefs = { notify_budget: true, notify_recurring: true, notify_spending: true, notify_savings: true, notify_inactive: true };
const empty = { now: new Date('2026-04-19T12:00:00Z'), prefs, budget: null, income: 0, expense: 0, recurring: [], savedWeek: 0, savedPrevWeek: 0, lastEntry: null, categories: [] };
const run = (o) => buildAlerts({ ...empty, ...o });

test('nothing to say for a new user', () => assert.deepStrictEqual(run({}), []));

test('budget: warns from 80 percent, then over; falls back to income', () => {
  assert.deepStrictEqual(run({ budget: 1000, expense: 799 }), []);
  assert.deepStrictEqual(run({ budget: 1000, expense: 800 }), [{ type: 'budget_near', of: 'budget', percent: 80, days_left: 12 }]);
  assert.strictEqual(run({ budget: 1000, expense: 1001 })[0].type, 'budget_over');
  assert.strictEqual(run({ income: 1000, expense: 900 })[0].of, 'income');
});

test('recurring: within three days, also across the month end', () => {
  const r = (day_of_month, active = true) => ({ name: 'x', amount_cents: 1, day_of_month, active });
  assert.deepStrictEqual(run({ recurring: [r(22), r(23), r(19), r(20, false)] }).map((a) => a.in_days), [3]);
  assert.strictEqual(run({ now: new Date('2026-04-29T00:00:00Z'), recurring: [r(1)] })[0].in_days, 2);
});

test('spending, savings and inactivity', () => {
  assert.deepStrictEqual(run({ categories: [{ category_id: 1, current: 13000, previous: 10000 }, { category_id: 2, current: 9000, previous: 1000 }] }), [{ type: 'category_up', category_id: 1, percent: 30 }]);
  assert.deepStrictEqual(run({ savedWeek: 20000, savedPrevWeek: 5000 }), [{ type: 'savings_up', more_cents: 15000 }]);
  assert.deepStrictEqual(run({ lastEntry: new Date('2026-04-16T11:00:00Z') }), [{ type: 'inactive', days: 3 }]);
  assert.deepStrictEqual(run({ lastEntry: new Date('2026-04-17T12:00:00Z') }), []);
});

test('each kind can be switched off', () => {
  const off = Object.fromEntries(Object.keys(prefs).map((k) => [k, false]));
  assert.deepStrictEqual(run({ prefs: off, budget: 1, expense: 100, savedWeek: 5, lastEntry: new Date('2026-01-01'), recurring: [{ name: 'x', amount_cents: 1, day_of_month: 20, active: true }], categories: [{ category_id: 1, current: 20000, previous: 6000 }] }), []);
});
