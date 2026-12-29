// The home page donut (D17). Run: node --test "tests/js/*.test.js"
import { test } from "node:test";
import assert from "node:assert/strict";
import { monthSplit } from "../../frontend/js/month-donut.js";

const expenses = [{ amount: 300000, kind: "essential" }];
const split = (budget) => monthSplit({ expenses, goal: null, plan: null, ...budget }, "2026-12-28");

test("expenses, saving and free money add up to the income", () => {
  const { over, parts } = split({ income: 600000, savedThisMonth: 150000 });
  assert.equal(over, 0);
  assert.deepEqual(parts.map((p) => [p.value, p.percent]), [[300000, 50], [150000, 25], [150000, 25]]);
});

test("spending more than the income is reported, never a negative part", () => {
  const { over, parts } = split({ income: 400000, savedThisMonth: 150000 });
  assert.equal(over, 50000);
  assert.equal(parts[2].value, 0);
  assert.equal(Math.round(parts.reduce((sum, p) => sum + p.ring, 0)), 100);
});

test("no income", () => {
  assert.equal(split({ income: 0 }).income, 0);
});
