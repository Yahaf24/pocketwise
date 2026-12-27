import { test } from 'node:test';
import assert from 'node:assert';
import { dailyBudget, afford, parseMonth, monthLabel, monthlyNeeded, today } from '../src/money.js';

const date = new Date(2026, 3, 11); // April 11: 20 days left, today included

test('matches the spec example: 6000 income, 2550 spent, 1000 savings goal', () => {
  const r = dailyBudget({ income: 600000, expense: 255000, savingsGoal: 100000, saved: 65000, date });
  assert.deepStrictEqual(r, { available: 245000, daysLeft: 20, daily: 12250 });
});

test('upcoming recurring charges and extra savings are set aside', () => {
  assert.strictEqual(dailyBudget({ income: 600000, savingsGoal: 100000, saved: 150000, pending: 50000, date }).available, 400000);
});

test('a total budget caps the amount, and works without income', () => {
  assert.strictEqual(dailyBudget({ income: 600000, expense: 100000, budget: 300000, date }).available, 200000);
  assert.strictEqual(dailyBudget({ expense: 100000, budget: 300000, date }).available, 200000);
});

test('overspending gives zero per day; no income and no budget gives nothing', () => {
  const r = dailyBudget({ income: 100000, expense: 150000, date });
  assert.strictEqual(r.available, -50000);
  assert.strictEqual(r.daily, 0);
  assert.strictEqual(dailyBudget({ expense: 100, date }).available, null);
});

test('last day of the month counts as one day, and dates are local', () => {
  assert.strictEqual(dailyBudget({ income: 100, date: new Date(2026, 1, 28) }).daysLeft, 1);
  assert.strictEqual(today(new Date(2026, 0, 5, 0, 30)), '2026-01-05');
});

test('afford: spec example, a large purchase, too expensive, nothing left', () => {
  const d = { available: 245000, daysLeft: 20 };
  assert.deepStrictEqual(afford(35000, d), { after: 210000, percent: 14.3, verdict: 'yes', dailyAfter: 10500 });
  assert.strictEqual(afford(200000, d).verdict, 'careful');
  assert.strictEqual(afford(245000, d).after, 0);
  assert.strictEqual(afford(300000, d).verdict, 'no');
  assert.deepStrictEqual(afford(100, { available: -500, daysLeft: 5 }), { after: -600, percent: null, verdict: 'no', dailyAfter: 0 });
});

test('parseMonth accepts this month and the future, and rejects the rest', () => {
  assert.strictEqual(parseMonth('6/2027', date), '2027-06-30');
  assert.strictEqual(parseMonth(' 04.2026 ', date), '2026-04-30');
  assert.strictEqual(parseMonth('2/2028', date), '2028-02-29');
  for (const x of ['3/2026', '13/2027', '0/2027', '6/27', 'june', '', '5/2090']) assert.strictEqual(parseMonth(x, date), null, x);
  assert.strictEqual(monthLabel('2027-06-30'), '06/2027');
});

test('monthlyNeeded splits what is left over the months, current one included', () => {
  const g = { target_cents: 400000, saved_cents: 240000, target_date: '2026-07-31' };
  assert.deepStrictEqual(monthlyNeeded(g, date), { overdue: false, months: 4, cents: 40000 });
  assert.strictEqual(monthlyNeeded({ ...g, saved_cents: 300000, target_date: '2026-06-30' }, date).cents, 33400);
  assert.strictEqual(monthlyNeeded({ ...g, target_date: '2026-03-31' }, date).overdue, true);
  assert.strictEqual(monthlyNeeded({ ...g, target_date: null }, date), null);
  assert.strictEqual(monthlyNeeded({ ...g, saved_cents: 400000 }, date), null);
});
