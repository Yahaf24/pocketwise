// "Is it worth buying?" (D16). Run: node --test "tests/js/*.test.js"
import { test } from "node:test";
import assert from "node:assert/strict";
import { advise } from "../../frontend/js/purchase.js";

const budget = { income: 400000, expenses: [{ amount: 320000, kind: "essential" }], goal: null, plan: null }; // ₪800 free
const goal = { target: 600000, saved: 0, deadline: "2027-07-01" };
const ask = (price, extra = {}) => advise(price, { ...budget, ...extra }, "2027-01-01");

test("it fits when it is within what is left", () => {
  assert.equal(ask(80000).kind, "ok");
  assert.equal(ask(80001).kind, "wait");
});

test("the plan is set aside first", () => {
  const extra = { goal, plan: { monthly: 75000 } };
  assert.equal(ask(5000, extra).kind, "ok");
  assert.equal(ask(20000, extra).months, 4);
});

test("money already saved this month is not counted as spare", () => {
  const advice = ask(50000, { savedThisMonth: 60000 });
  assert.deepEqual([advice.saving, advice.left, advice.kind, advice.months], [60000, 20000, "wait", 1]);
});

test("when the goal needs everything it suggests checking later", () => {
  assert.equal(ask(100, { goal }).kind, "later"); // ₪1,000 a month needed
});
