// The browser engine must give the same answers as tests/vectors.json. Run: node --test "tests/js/*.test.js"
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { addContribution, addMonths, assess, formatMoney, goalLight, parseAmount, planningMonths, reduceExpenses, shouldShowSuggestion, totalContributed } from "../../frontend/js/engine.js";

const VECTORS = JSON.parse(readFileSync(new URL("../vectors.json", import.meta.url), "utf-8"));
const MONEY = new Set(["balance", "essential", "flexible", "total_expenses", "remaining", "required_monthly",
  "monthly_remainder", "target", "reduction_needed", "flexible_total"]);
const agorot = (text) => (text.startsWith("-") ? -parseAmount(text.slice(1)) : parseAmount(text));

function check(actual, expected, path) {
  for (const [key, want] of Object.entries(expected)) {
    assert.ok(key in actual, `${path}.${key} missing`);
    if (want !== null && typeof want === "object") check(actual[key], want, `${path}.${key}`);
    else assert.equal(actual[key], MONEY.has(key) && typeof want === "string" ? agorot(want) : want, `${path}.${key}`);
  }
}

for (const c of VECTORS.cases) {
  test(`vector: ${c.id}`, () => {
    const profile = VECTORS.profiles[c.profile];
    const expenses = profile.expenses.map((e) => ({ ...e, amount: agorot(e.amount) }));
    const goal = { target: agorot(c.goal.target), saved: agorot(c.goal.saved ?? "0"), deadline: c.goal.deadline };
    check(assess(agorot(profile.income), expenses, goal, c.today), c.expect, c.id);
  });
}

test("months are clamped to the end of the month", () => {
  assert.equal(addMonths("2027-01-31", 1), "2027-02-28");
  assert.equal(addMonths("2028-01-31", 1), "2028-02-29");
  assert.equal(addMonths("2026-12-15", 1), "2027-01-15");
  assert.equal(addMonths("9999-12-01", 1), null);
  assert.equal(planningMonths("2026-11-08", "2027-05-07"), 5);
  assert.equal(planningMonths("2026-11-08", "2026-11-08"), 0);
});

test("typed amounts become whole agorot, without floats", () => {
  for (const [text, want] of [["1,200.50", 120050], ["₪800", 80000], ["$5", 500], ["0.29", 29], [".5", 50], ["7.", 700],
    ["1.100", 110], [" 12 ", 1200], ["10000000", 1_000_000_000]]) assert.equal(parseAmount(text), want, text);
  for (const bad of ["", " ", "₪", ".", "abc", "-5", "1.234", "1.2.3", "10000000.01", "1e3", "Infinity", null, undefined])
    assert.equal(parseAmount(bad), null, String(bad));
});

test("money display and goal light match the Python rules", () => {
  for (const [value, want] of [[80000, "₪800"], [80001, "₪800.01"], [50, "₪0.50"], [123456789, "₪1,234,567.89"], [-20000, "-₪200"], [0, "₪0"]])
    assert.equal(formatMoney(value), want);
  assert.equal(formatMoney(123450, "USD"), "$1,234.50");
  assert.throws(() => formatMoney(1.5), TypeError);
  assert.equal(goalLight("already_achieved"), "celebrate");
  assert.throws(() => goalLight("other"), RangeError);
});

test("savings: the same id counts once, amounts must be above zero (D7, T09)", () => {
  const first = { id: "a", amount: 20000, date: "2026-11-08" };
  const list = addContribution(addContribution(addContribution([], first), { id: "b", amount: 5050, date: "2026-11-09" }), { ...first });
  assert.equal(list.length, 2);
  assert.equal(totalContributed(list), 25050);
  assert.equal(totalContributed([]), 0);
  for (const bad of [{ ...first, amount: 0 }, { ...first, amount: 1.5 }, { ...first, amount: "5" }, { ...first, id: "" }])
    assert.throws(() => addContribution([], bad), RangeError);
});

test("a rejected suggestion returns only when the numbers change or the user asks (D5)", () => {
  const rejections = [{ type: "alt_a", fingerprint: "f1" }];
  assert.equal(shouldShowSuggestion("alt_a", "f1", rejections), false);
  assert.equal(shouldShowSuggestion("alt_b", "f1", rejections), true);
  assert.equal(shouldShowSuggestion("alt_a", "f2", rejections), true);
  assert.equal(shouldShowSuggestion("alt_a", "f1", rejections, true), true);
});

test("only flexible expenses can be reduced, and never below zero (rule 3)", () => {
  const expenses = [{ id: "r", name: "Rent", amount: 180000, kind: "essential" }, { id: "c", name: "Coffee", amount: 25000, kind: "flexible" }];
  assert.deepEqual(reduceExpenses(expenses, { c: 15000 }), [{ id: "c", from: 25000, to: 10000 }]);
  assert.deepEqual(reduceExpenses(expenses, { c: 0 }), []);
  for (const bad of [{ r: 1 }, { c: 25001 }, { c: -1 }, { c: 1.5 }, { x: 1 }]) assert.throws(() => reduceExpenses(expenses, bad), RangeError);
  assert.equal(expenses[1].amount, 25000);
});
