// The goal screen's progress meter (D18). Run: node --test "tests/js/*.test.js"
import { test } from "node:test";
import assert from "node:assert/strict";
import { meterFacts } from "../../frontend/js/goal-meter.js";
import { ALREADY_ACHIEVED, FEASIBLE, NOT_FEASIBLE } from "../../frontend/js/engine.js";

const a = { saved: 300000, target: 500000, remaining: 200000, required_monthly: 50000 };

test("percent, monthly saving and time left", () => {
  assert.deepEqual(meterFacts({ ...a, status: FEASIBLE }), { percent: 60, monthly: 50000, months: 4 });
  assert.deepEqual(meterFacts({ ...a, status: NOT_FEASIBLE }, 80000), { percent: 60, monthly: 80000, months: 3 });
});

test("no estimate without a monthly amount", () => {
  assert.deepEqual(meterFacts({ ...a, status: NOT_FEASIBLE }), { percent: 60, monthly: null, months: null });
});

test("100% only when the goal is really reached", () => {
  assert.equal(meterFacts({ ...a, saved: 499999, remaining: 1, status: FEASIBLE }).percent, 99);
  assert.deepEqual(meterFacts({ saved: 600000, target: 500000, remaining: 0, status: ALREADY_ACHIEVED }), { percent: 100, monthly: null, months: null });
});
