// The home page donut (D17). Run: node --test "tests/js/*.test.js"
import { test } from "node:test";
import assert from "node:assert/strict";
import { monthSplit, shortfall } from "../../frontend/js/month-donut.js";

const expenses = [{ amount: 300000, kind: "essential" }];
const split = (budget) => monthSplit({ expenses, goal: null, plan: null, ...budget }, "2026-12-28");

const amounts = (parts) => parts.map((p) => [p.value, p.percent]);
const total = (parts) => parts.reduce((sum, p) => sum + p.percent, 0);

test("the chart splits the income between expenses and the free rest; saving is apart", () => {
  const month = split({ income: 600000, savedThisMonth: 150000 });
  assert.deepEqual(amounts(month.parts), [[300000, 50], [300000, 50]]);
  assert.equal(month.saving, 150000);
  assert.equal(month.left, 150000);
});

test("saving above what is free never pushes the percents past 100", () => {
  const month = split({ income: 400000, plan: { monthly: 140000 }, goal: { target: 600000, saved: 0, deadline: "2027-06-01" } });
  assert.equal(total(month.parts), 100);
  assert.deepEqual([month.required, month.missing, month.above], [140000, 40000, 0]);
  assert.match(shortfall(month), /₪400\./);
});

test("expenses above the income fill the chart, and the rest is reported apart", () => {
  const month = split({ income: 200000, plan: { monthly: 50000 }, goal: { target: 600000, saved: 0, deadline: "2027-06-01" } });
  assert.deepEqual(amounts(month.parts), [[300000, 100], [0, 0]]);
  assert.equal(Math.round(month.parts.reduce((sum, p) => sum + p.ring, 0)), 100);
  assert.deepEqual([month.required, month.missing, month.above], [50000, 50000, 100000]);
  assert.doesNotMatch(shortfall(month), /חיסכון|לחסוך/);
});

test("rounding never breaks 100%", () => {
  for (const income of [300001, 333333, 470000, 800000]) assert.equal(total(split({ income }).parts), 100);
});

test("this month's one-time expenses are part of what was spent", () => {
  const month = split({ income: 600000, spentOnce: 30000 });
  assert.deepEqual(month.parts.map((p) => p.value), [330000, 270000]);
});

test("money already saved this month is not counted as missing", () => {
  const month = split({ income: 400000, savedThisMonth: 150000,
    plan: { monthly: 140000 }, goal: { target: 600000, saved: 150000, deadline: "2027-06-01" } });
  assert.equal(month.missing, 0);
});

test("no income", () => {
  assert.equal(split({ income: 0 }).income, 0);
});

test("when the month fits there is nothing to say", () => {
  assert.equal(shortfall(split({ income: 600000 })), "");
});
