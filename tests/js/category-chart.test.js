// Planned against actual per category (D19). Run: node --test "tests/js/*.test.js"
import { test } from "node:test";
import assert from "node:assert/strict";
import { categoryRows } from "../../frontend/js/category-chart.js";

const rows = (expenses, budgets) => Object.fromEntries(categoryRows(expenses, budgets).map((r) => [r.id, r]));

test("ok, near the limit, over it, and no budget", () => {
  const r = rows([{ category: "food", amount: 500 }, { category: "fun", amount: 900 }, { category: "clothes", amount: 1100 }, { amount: 50 }],
    { food: 1000, fun: 1000, clothes: 1000 });
  assert.deepEqual([r.food.status, r.food.left, r.fun.status, r.clothes.status, r.clothes.left], ["ok", 500, "near", "over", -100]);
  assert.deepEqual([r.other.status, r.other.actual, r.other.planned], ["none", 50, null]);
});

test("a category with nothing in it is not shown", () => {
  assert.deepEqual(categoryRows([], {}), []);
});
