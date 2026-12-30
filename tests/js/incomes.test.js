// Sources of income (D28). Run: node --test "tests/js/*.test.js"
import { test } from "node:test";
import assert from "node:assert/strict";
import { createGuestStore, earnedInMonth } from "../../frontend/js/storage.js";
import { advise } from "../../frontend/js/purchase.js";
import { monthHistory } from "../../frontend/js/reports-data.js";

const memory = (start) => {
  const items = new Map(start ? [["pocketwise.guest.v1", JSON.stringify(start)]] : []);
  return { getItem: (k) => items.get(k) ?? null, setItem: (k, v) => items.set(k, v), removeItem: (k) => items.delete(k) };
};
const id = (n) => `10000000-0000-4000-8000-00000000000${n}`;
const salary = { id: id(1), name: "Work", category: "salary", amount: 300000, kind: "fixed" };
const present = { id: id(2), name: "Gift", category: "family", amount: 50000, kind: "once", date: "2026-12-05" };

test("an income saved before there were sources is kept as one source", async () => {
  const store = createGuestStore(memory({ version: 1, income: 400000, expenses: [] }));
  assert.deepEqual((await store.listIncomes()).map((i) => [i.amount, i.kind]), [[400000, "fixed"]]);
  await store.saveIncome(salary);
  assert.equal(await store.getIncome(), 700000);
});

test("the monthly income is the sum of the fixed sources", async () => {
  const store = createGuestStore(memory());
  await store.saveIncome(salary);
  await store.saveIncome(present);
  assert.equal(await store.getIncome(), 300000);
  await store.saveIncome({ ...salary, amount: 350000 });
  assert.equal(await store.getIncome(), 350000);
  await store.removeIncome(salary.id);
  assert.equal(await store.getIncome(), 0);
  assert.equal((await store.listIncomes()).length, 1);
});

test("a one-time income counts in its month only", () => {
  assert.equal(earnedInMonth([salary, present], "2026-12-30"), 50000);
  assert.equal(earnedInMonth([salary, present], "2027-01-01"), 0);
  const month = advise(0, { income: 300000, earnedOnce: 50000, expenses: [] }, "2026-12-30");
  assert.deepEqual([month.income, month.left], [350000, 350000]);
});

test("the history adds one-time incomes and keeps the saved part apart", () => {
  const history = [{ month: "2026-12", income: 300000, expenses: [] }];
  const [now] = monthHistory(history, [], "2026-12-30", 12, [salary, present]);
  assert.deepEqual([now.income, now.base], [350000, 300000]);
});
