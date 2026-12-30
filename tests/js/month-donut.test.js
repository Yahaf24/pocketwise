// The home page donut (D17). Run: node --test "tests/js/*.test.js"
import { test } from "node:test";
import assert from "node:assert/strict";
import { monthSplit, shortfall } from "../../frontend/js/month-donut.js";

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

test("this month's one-time expenses are part of what was spent", () => {
  const { over, parts } = split({ income: 600000, savedThisMonth: 150000, spentOnce: 30000 });
  assert.equal(over, 0);
  assert.deepEqual(parts.map((p) => p.value), [330000, 150000, 120000]);
});

test("no income", () => {
  assert.equal(split({ income: 0 }).income, 0);
});

test("when the income covers the expenses, the text is about saving for the goal", () => {
  const { label, text } = shortfall(split({ income: 400000, savedThisMonth: 150000 }));
  assert.match(label, /לחיסכון/);
  assert.match(text, /כדי לחסוך ליעד החודש צריך עוד ₪500\./);
});

test("when the expenses alone are above the income, saving is not blamed", () => {
  for (const savedThisMonth of [0, 50000]) {
    const { label, text } = shortfall(split({ income: 200000, savedThisMonth }));
    assert.doesNotMatch(label + text, /חיסכון|לחסוך/);
    assert.match(text, savedThisMonth ? /₪1,500/ : /₪1,000/);
  }
});

test("the shortfall text is supportive", () => {
  for (const income of [200000, 400000]) {
    const { label, text } = shortfall(split({ income, savedThisMonth: 150000 }));
    assert.match(text, /בואו נבדוק יחד את האפשרויות/);
    assert.doesNotMatch(label + text, /גירעון|גבוהים|חריגה/);
  }
});
