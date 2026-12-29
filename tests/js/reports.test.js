// The calculations of the reports screen (D21). Run: node --test "tests/js/*.test.js"
import { test } from "node:test";
import assert from "node:assert/strict";
import { byCategory, change, filterItems, inRange, monthSpending, monthSummary, periodRange, previousRange }
  from "../../frontend/js/reports-data.js";

test("week from Sunday, month and year, and the period before each", () => {
  assert.deepEqual(periodRange("week", "2026-12-29"), { from: "2026-12-27", to: "2027-01-02" });
  assert.deepEqual(periodRange("month", "2028-02-10"), { from: "2028-02-01", to: "2028-02-29" });
  assert.deepEqual(periodRange("year", "2026-12-29"), { from: "2026-01-01", to: "2026-12-31" });
  assert.deepEqual(previousRange("month", periodRange("month", "2027-01-15")), { from: "2026-12-01", to: "2026-12-31" });
  assert.deepEqual(previousRange("year", periodRange("year", "2027-01-15")), { from: "2026-01-01", to: "2026-12-31" });
  assert.deepEqual(previousRange("days", { from: "2026-03-10", to: "2026-03-12" }), { from: "2026-03-07", to: "2026-03-09" });
});

const once = [{ name: "Shoes", amount: 30000, date: "2026-12-01", category: "clothes" }, { name: "gift", amount: 5000, date: "2026-11-30", category: "presents" }];
const monthly = [{ name: "Rent", amount: 180000, category: "rent" }];

test("a month holds the monthly expenses and only its own dated ones", () => {
  assert.deepEqual(monthSpending(monthly, once, "2026-12-29").map((e) => e.name), ["Rent", "Shoes"]);
  assert.deepEqual(inRange(once, { from: "2026-11-30", to: "2026-11-30" }).map((e) => e.name), ["gift"]);
});

test("change in agorot and percent; no earlier records means no comparison", () => {
  assert.deepEqual(change([{ amount: 150 }], [{ amount: 100 }]), { diff: 50, percent: 50 });
  assert.deepEqual(change([], [{ amount: 100 }]), { diff: -100, percent: -100 });
  assert.equal(change([{ amount: 150 }], []), null);
});

test("categories by size, and search by name, category and amount", () => {
  assert.deepEqual(byCategory([...monthly, ...once]).map((g) => [g.id, g.amount]), [["rent", 180000], ["clothes", 30000], ["presents", 5000]]);
  assert.deepEqual(filterItems(once, { text: "sho" }).length, 1);
  assert.deepEqual(filterItems(once, { category: "presents", min: 5000, max: 5000 }).length, 1);
  assert.deepEqual(filterItems(once, { min: 40000 }), []);
});

test("monthly summary", () => {
  const s = monthSummary({ income: 400000, expenses: monthly, oneTime: once, contributions: [{ amount: 20000, date: "2026-12-05" }], plan: null }, "2026-12-29");
  assert.deepEqual(s, { income: 400000, spent: 210000, saved: 20000, planned: null, left: 170000 });
});
