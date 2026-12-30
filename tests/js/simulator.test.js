// "What if?" (D29). Run: node --test "tests/js/*.test.js"
import { test } from "node:test";
import assert from "node:assert/strict";
import { simulate, withCuts } from "../../frontend/js/simulator-data.js";

const today = "2026-12-30";
const expenses = [{ id: "r", amount: 200000, kind: "essential" }, { id: "f", amount: 60000, kind: "flexible" }];
const goal = { id: "main", name: "g", target: 600000, saved: 0, deadline: "2027-06-30", priority: 0, archived: false, contributions: [] };
const budget = { income: 340000, expenses, goals: [goal] };
const run = (changes, extra = {}) => simulate({ ...budget, ...extra }, changes, today);

test("cutting a flexible expense or earning more brings the goal closer", () => {
  const cut = run({ cuts: { f: 20000 } });
  assert.deepEqual([cut.now.free, cut.after.free, cut.now.months, cut.after.months, cut.earlier], [80000, 100000, 8, 6, 2]);
  assert.deepEqual([cut.now.state, cut.after.state], ["off", "on_track"]);
  assert.equal(run({ incomeChange: 50000 }).after.months, 5);
});

test("a purchase pushes the goal back", () => {
  assert.equal(run({ purchase: 160000 }).earlier, -2);
});

test("essential expenses are never cut and nothing goes below zero", () => {
  assert.deepEqual(withCuts(expenses, { r: 1000, f: 999999 }).map((e) => e.amount), [200000, 0]);
});

test("the real data is not changed", () => {
  const before = JSON.stringify(budget);
  run({ incomeChange: -100000, cuts: { f: 20000 }, purchase: 5000 });
  assert.equal(JSON.stringify(budget), before);
});

test("nothing free means no date, and no goal means no goal numbers", () => {
  assert.equal(run({ incomeChange: -100000 }).after.months, null);
  assert.equal(run({}, { goals: [] }).after.state, null);
});
