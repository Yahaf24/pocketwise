// Planned against actual per category (D19). Run: node --test "tests/js/*.test.js"
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CATEGORIES, applyCategorySettings, categoryName, categoryRows, sentence } from "../../frontend/js/category-chart.js";

const rows = (expenses, budgets) => Object.fromEntries(categoryRows(expenses, budgets).map((r) => [r.id, r]));

test("ok, near the limit, over it, and no budget", () => {
  const r = rows([{ category: "food", amount: 500 }, { category: "fun", amount: 900 }, { category: "clothes", amount: 1100 }, { amount: 50 }],
    { food: 1000, fun: 1000, clothes: 1000 });
  assert.deepEqual([r.food.status, r.food.left, r.fun.status, r.clothes.status, r.clothes.left], ["ok", 500, "near", "over", -100]);
  assert.deepEqual([r.other.status, r.other.actual, r.other.planned], ["none", 50, null]);
});

test("spending exactly what was planned, such as rent, is not a warning", () => {
  const { rent } = rows([{ category: "rent", amount: 180000 }], { rent: 180000 });
  assert.deepEqual([rent.status, rent.left], ["ok", 0]);
  assert.match(sentence(rent), /בדיוק לפי התכנון/);
});

test("the wording is calm: no warning signs, and it says how much more than planned", () => {
  const r = rows([{ category: "fun", amount: 950 }, { category: "food", amount: 1500 }], { fun: 1000, food: 1000 });
  assert.equal(r.fun.status, "near");
  assert.match(sentence(r.food), /יותר מהתכנון/);
  for (const row of [r.fun, r.food]) assert.doesNotMatch(sentence(row), /[⛔⚠]|חריגה|תקרה/u);
});

test("a category with nothing in it is not shown", () => {
  assert.deepEqual(categoryRows([], {}), []);
});

test("every category has one id, an icon, and is accepted by the browser store and the server", () => {
  const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
  const ids = CATEGORIES.map(([id]) => id);
  assert.equal(new Set(ids).size, ids.length);
  const [icons, store, server] = ["frontend/img/icons.svg", "frontend/js/storage.js", "backend/app/budget.py"].map(read);
  for (const id of ids) {
    assert.ok(icons.includes(`id="cat-${id}"`), `icon ${id}`);
    for (const list of [store, server]) assert.ok(list.match(/CATEGORIES = [\[(]([^\])]*)/)[1].includes(`"${id}"`), id);
  }
});
test("own categories come before other, built-ins can be renamed, and hiding keeps what was spent", () => {
  const own = "c-3f2b1c9e-8a4d-4b6e-9f10-2c5d7e8a9b01", built = CATEGORIES.length;
  applyCategorySettings([{ id: own, name: "Coffee", colour: "#112233", icon: "restaurants", hidden: false },
    { id: "fun", name: "Games", colour: "#000000", icon: "fun", hidden: true },
    { id: "pets", name: null, colour: "#000000", icon: "pets", hidden: true }]);
  assert.deepEqual([CATEGORIES.length, CATEGORIES.at(-2)[0], CATEGORIES.at(-1)[0]], [built + 1, own, "other"]);
  assert.deepEqual([categoryName(own), categoryName("fun"), categoryName("no-such")], ["Coffee", "Games", categoryName("other")]);
  const rows = categoryRows([{ category: "fun", amount: 100 }, { category: own, amount: 50 }], { pets: 1000 });
  assert.deepEqual(rows.map((r) => r.id), ["fun", own]);
  applyCategorySettings([]);
  assert.equal(CATEGORIES.length, built);
});