// Checking a purchase and the wishlist (D24). Run: node --test "tests/js/*.test.js"
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkPurchase, sortWishes, spentFromFree } from "../../frontend/js/wishlist-data.js";
import { allGoals } from "../../frontend/js/goals-data.js";
import { createGuestStore } from "../../frontend/js/storage.js";

const today = "2026-12-29", deadline = "2027-10-29"; // ten whole months
const goal = { name: "Laptop", target: 500000, initialSaved: 0, deadline }; // asks 50000 a month
const trip = { id: "t", name: "Trip", target: 200000, initialSaved: 0, deadline, priority: 1, archived: false, contributions: [] }; // 20000
const expenses = [{ name: "Rent", amount: 200000, kind: "essential" }, { name: "Fun", amount: 100000, kind: "flexible" }];
const goals = allGoals({ goal, contributions: [], extraGoals: [trip] });
const budget = { income: 400000, expenses, goal: { target: goal.target, saved: 0, deadline }, plan: null, otherSaving: 20000 };

test("green fits, orange takes from the saving, red takes from the month's expenses", () => {
  const green = checkPurchase(30000, budget, goals, today);
  assert.deepEqual([green.before, green.after, green.colour, green.months, green.essential], [30000, 0, "green", 0, 200000]);
  assert.deepEqual(green.impact.map((i) => i.delay), [0, 0]);
  assert.equal(checkPurchase(100000, budget, goals, today).colour, "orange");
  assert.equal(checkPurchase(100001, budget, goals, today).colour, "red");
  assert.equal(checkPurchase(100, { ...budget, income: 0 }, goals, today).colour, null);
});

test("the least important goal is delayed first, and a date is estimated from the free money", () => {
  const result = checkPurchase(90000, budget, goals, today);
  assert.deepEqual(result.impact.map((i) => [i.goal.id, i.delay]), [["main", 0], ["t", 3]]); // 60000 missing, 20000 a month
  assert.deepEqual([result.short, result.months, result.date], [60000, 2, "2027-02-28"]);
  const nothing = checkPurchase(1000, { ...budget, income: 300000 }, goals, today);
  assert.deepEqual([nothing.months, nothing.date, nothing.impact.map((i) => i.delay)], [null, null, [null, null]]);
});

test("a purchase paid from its own savings is not taken from the free money again", () => {
  const own = allGoals({ goal: null, contributions: [], extraGoals: [{ ...trip, initialSaved: 70000, archived: true }] });
  const bought = [{ id: "t", amount: 100000, date: today }, { id: "x", amount: 500, date: today }, { id: "y", amount: 900, date: "2026-11-01" }];
  assert.equal(spentFromFree(bought, own, today), 30500);
  assert.deepEqual(sortWishes([{ id: "a", name: "a", priority: 1 }, { id: "x", name: "x", priority: 1 }, { id: "b", name: "b", priority: 3 }], bought)
    .map((w) => [w.id, w.bought]), [["a", false], ["b", false], ["x", true]]);
});

test("guest mode: a wish is not an expense, and saving it again changes it", async () => {
  const data = new Map();
  const store = createGuestStore({ getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) });
  await store.saveWish({ id: "w", name: " Bag ", price: 100 });
  await store.saveWish({ id: "w", name: "Bag", price: 200, priority: 1 });
  assert.deepEqual(await store.listWishes(), [{ id: "w", name: "Bag", price: 200, category: "other", priority: 1, notify: true, image: null }]);
  assert.deepEqual([await store.listExpenses(), await store.listGifts()], [[], []]);
  await assert.rejects(() => store.saveWish({ id: "z", name: "z", price: 1, image: "javascript:1" }));
  await store.removeWish("w");
  assert.deepEqual(await store.listWishes(), []);
});
