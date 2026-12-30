// Smart alerts (D30). Run: node --test "tests/js/*.test.js"
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAlerts, nextDue } from "../../frontend/js/alerts-data.js";
import { createGuestStore } from "../../frontend/js/storage.js";

const today = "2026-12-30";
const data = { rows: [], spent: 0, income: 0, expenses: [], oneTime: [], goals: [] };
const types = (changes) => buildAlerts({ ...data, ...changes }, today).map((a) => a.type);

test("nothing to say about an empty budget", () => {
  assert.deepEqual(types({}), []);
});

test("month and category alerts", () => {
  const rows = [{ id: "food", status: "near" }, { id: "rent", status: "ok" }];
  assert.deepEqual(types({ rows, income: 100, spent: 200, oneTime: [{ date: today }] }), ["month", "category"]);
});

test("a bill is mentioned up to three days before, also across the year", () => {
  assert.equal(nextDue(31, "2027-02-10"), "2027-02-28");
  assert.equal(nextDue(2, today), "2027-01-02");
  const expenses = [{ id: "a", name: "n", amount: 100, dueDay: 2 }, { id: "b", name: "m", amount: 100, dueDay: 20 }];
  const bills = buildAlerts({ ...data, expenses, oneTime: [{ date: today }] }, today);
  assert.deepEqual(bills.map((a) => [a.type, a.days]), [["bill", 3]]);
});

test("only the highest milestone of each goal", () => {
  const goals = [{ id: "g", name: "g", target: 100, saved: 80, archived: false }];
  assert.deepEqual(buildAlerts({ ...data, goals }, today).map((a) => a.milestone), [75]);
});

test("a week without a dated expense asks for an update", () => {
  assert.deepEqual(types({ income: 100, oneTime: [{ date: "2026-12-20" }] }), ["update"]);
  assert.deepEqual(types({ income: 100, oneTime: [{ date: "2026-12-25" }] }), []);
});

test("the payment day is saved with the expense, and only when given", async () => {
  const items = new Map();
  const store = createGuestStore({ getItem: (k) => items.get(k) ?? null, setItem: (k, v) => items.set(k, v), removeItem: (k) => items.delete(k) });
  const rent = { name: "Rent", amount: 100, kind: "essential", category: "rent" };
  assert.equal((await store.addExpense({ ...rent, dueDay: 5 })).dueDay, 5);
  assert.equal("dueDay" in (await store.addExpense(rent)), false);
  await assert.rejects(store.addExpense({ ...rent, dueDay: 32 }));
});
