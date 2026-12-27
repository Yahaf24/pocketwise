// "Is it worth buying?" (D16). Run: node --test "tests/js/*.test.js"
import { test } from "node:test";
import assert from "node:assert/strict";
import { advise, searchLinks } from "../../frontend/js/purchase.js";

const budget = { income: 400000, expenses: [{ amount: 320000, kind: "essential" }], goal: null, plan: null }; // ₪800 free
const goal = { target: 600000, saved: 0, deadline: "2027-07-01" };

test("without a goal the free money decides", () => {
  assert.equal(advise(80000, budget, "2027-01-01").kind, "ok");
  assert.deepEqual(advise(80001, budget, "2027-01-01"), { kind: "wait", spare: 80000, months: 2 });
});

test("the confirmed plan is set aside first", () => {
  const planned = { ...budget, goal, plan: { monthly: 75000 } };
  assert.deepEqual(advise(20000, planned, "2027-01-01"), { kind: "wait", spare: 5000, months: 4 });
});

test("when the goal needs everything, it suggests another time", () => {
  assert.equal(advise(100, { ...budget, goal }, "2027-01-01").kind, "careful"); // ₪1,000 a month needed
});

test("the product name is encoded in the search links", () => {
  assert.ok(searchLinks("a&b c").every(([, url]) => url.endsWith("a%26b%20c")));
});
