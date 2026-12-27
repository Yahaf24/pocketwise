const test = require('node:test');
const assert = require('node:assert');
const { today, addDays, weekStart, weekProgress, medals } = require('../challenges');

const start = '2026-04-19'; // a Sunday
const week = Array.from({ length: 7 }, (_, i) => addDays(start, i));
const none = { checkins: [], deposits: [], entryDays: [] };
const run = (o, end = week[6]) => Object.fromEntries(weekProgress(start, end, { ...none, ...o }).map((c) => [c.id, c]));

test('weeks start on Sunday and days follow Israel time', () => {
  assert.strictEqual(weekStart('2026-04-25'), start);
  assert.strictEqual(weekStart(start), start);
  assert.strictEqual(today(new Date('2026-04-18T22:30:00Z')), '2026-04-19');
});

test('check-ins count only this week', () => {
  assert.strictEqual(run({ checkins: [...week, '2026-04-18'] }).no_delivery.done, true);
  assert.strictEqual(run({ checkins: week.slice(0, 4) }).no_delivery.progress, 4);
});

test('saving: withdrawals subtract, never below zero', () => {
  const dep = (amount, day = week[1]) => ({ day, amount });
  assert.strictEqual(run({ deposits: [dep(7500)] }).save_extra.progress, 7500);
  assert.strictEqual(run({ deposits: [dep(12000), dep(-5000)] }).save_extra.done, false);
  assert.strictEqual(run({ deposits: [dep(-5000)] }).save_extra.progress, 0);
  assert.strictEqual(run({ deposits: [dep(20000, '2026-04-18')] }).save_extra.progress, 0);
});

test('streak breaks on a missed day; today still open does not break it', () => {
  assert.strictEqual(run({ entryDays: week }).log_streak.done, true);
  assert.strictEqual(run({ entryDays: week.slice(0, 5) }, week[5]).log_streak.progress, 5);
  assert.strictEqual(run({ entryDays: [week[0], week[2]] }, week[2]).log_streak.progress, 1);
});

test('medals by points', () => {
  assert.deepStrictEqual(medals(500).map((m) => m.earned), [true, true, false]);
});
