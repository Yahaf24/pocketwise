import test from 'node:test';
import assert from 'node:assert';
import { toCents, shekel, thisMonth } from '../src/money.js';

test('toCents parses shekel input into agorot', () => {
  assert.strictEqual(toCents('48'), 4800);
  assert.strictEqual(toCents('12,5'), 1250);
  assert.strictEqual(toCents('0.1'), 10);
  assert.strictEqual(toCents('19.99'), 1999);
});
test('toCents rejects invalid input', () => {
  for (const v of ['', 'abc', '-5', '0', 'NaN', 'Infinity']) assert.strictEqual(toCents(v), null, v);
});
test('shekel formats agorot', () => {
  assert.ok(shekel(14200).includes('142'));
  assert.ok(shekel(14200).startsWith('₪'));
});
test('thisMonth is YYYY-MM', () => assert.match(thisMonth(), /^\d{4}-\d{2}$/));

import { reachedGoal } from '../src/money.js';
test('reachedGoal fires only when the target is crossed', () => {
  assert.strictEqual(reachedGoal(900, 1000, 1000), true);
  assert.strictEqual(reachedGoal(900, 1200, 1000), true);
  assert.strictEqual(reachedGoal(900, 950, 1000), false);
  assert.strictEqual(reachedGoal(1000, 1100, 1000), false);
});
