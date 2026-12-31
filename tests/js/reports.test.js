// The calculations of the reports screen (D21). Run: node --test "tests/js/*.test.js"
import { test } from "node:test";
import assert from "node:assert/strict";
import { compareCategories, mergeHistory, periodItems, spendingOf, monthHistory, byCategory, categoryChanges, change, filterItems, inRange, insights, monthSeries, monthSpending, monthSummary, periodRange, previousRange }
  from "../../frontend/js/reports-data.js";
import { shekels, signedShekels, toXlsx } from "../../frontend/js/reports-export.js";
import { toPdf, wrap } from "../../frontend/js/reports-pdf.js";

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

test("six months, oldest first; months before the first record are unknown, not zero", () => {
  const series = monthSeries(once, [{ amount: 100, date: "2026-12-02" }], "2026-12-29");
  assert.deepEqual(series.map((m) => m.from.slice(0, 7)), ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
  assert.deepEqual(series.map((m) => m.spent), [null, null, null, null, 5000, 30000]);
  assert.deepEqual(series.map((m) => m.saved), [null, null, null, null, null, 100]);
  assert.deepEqual(monthSeries(once, [], "2027-01-15", 2).map((m) => m.spent), [30000, 0]);
});

test("categories up and down, the biggest first; nothing without earlier records", () => {
  assert.deepEqual(categoryChanges([once[0]], [once[1]]),
    [{ id: "clothes", diff: 30000, percent: null }, { id: "presents", diff: -5000, percent: -100 }]);
  assert.deepEqual(categoryChanges([once[0]], []), []);
});

test("insights come only from what was recorded", () => {
  const empty = { expenses: [], oneTime: [], contributions: [], plan: null, budgets: {} };
  assert.deepEqual(insights(empty, "2026-12-29"), []);
  const list = insights({ expenses: [{ name: "Rent", amount: 180000, category: "rent", kind: "essential" }], oneTime: once,
    contributions: [{ amount: 20000, date: "2026-12-05" }], plan: { monthly: 50000 }, budgets: { clothes: 20000, rent: 180000 } }, "2026-12-29");
  assert.deepEqual(list.map((i) => [i.type, i.id ?? null, i.amount]), [["planLeft", null, 30000], ["rise", "clothes", 30000],
    ["top", "rent", 180000], ["over", "clothes", 10000]]);
});
test("the Excel file: exact amounts, quoted text, and typed text is never a formula", () => {
  assert.deepEqual([shekels(5), shekels(12345), shekels(100000000)], ["0.05", "123.45", "1000000.00"]);
  const file = new TextDecoder().decode(toXlsx([{ name: "דוח", header: ["שם", "סכום", "תאריך"],
    rows: [['=1+1 <"&">', { money: 12345 }, { date: "2026-12-31" }], ["مصروف", { money: -150 }, ""]] }]));
  assert.ok(file.startsWith("PK"));
  assert.match(file, /rightToLeft="1"/);
  assert.match(file, /<sheet name="דוח"/);
  assert.match(file, /t="inlineStr"><is><t xml:space="preserve">=1\+1 &lt;&quot;&amp;&quot;&gt;<\/t>/);
  assert.doesNotMatch(file, /<f>/);
  assert.match(file, /<c r="B2" s="2"><v>123\.45<\/v>/);
  assert.match(file, /<c r="C2" s="3"><v>46387<\/v>/);
  assert.match(file, /<c r="B3" s="2"><v>-1\.50<\/v>/);
  assert.match(file, /مصروف/);
});
test("sheet names that are too long or repeated still make a valid workbook", () => {
  const sheet = (name) => ({ name, header: ["a"], rows: [] });
  const file = new TextDecoder().decode(toXlsx([sheet("a/b"), sheet("a b"), sheet("x".repeat(40))], { rtl: false }));
  assert.match(file, /<sheet name="a b"/);
  assert.match(file, /<sheet name="a b 2"/);
  assert.match(file, new RegExp(`<sheet name="${"x".repeat(28)}"`));
  assert.doesNotMatch(file, /rightToLeft/);
});
test("the PDF file: a page for each picture, and offsets that point at the objects", () => {
  const text = new TextDecoder("latin1").decode(toPdf([new Uint8Array([255, 216, 255, 217]), new Uint8Array([255, 216, 0, 217])]));
  assert.ok(text.startsWith("%PDF-1.4"));
  assert.match(text, /\/Count 2 /);
  const xref = Number(/startxref\n(\d+)/.exec(text)[1]);
  assert.equal(text.indexOf("xref\n0 9"), xref);
  [...text.slice(xref).matchAll(/(\d{10}) 00000 n/g)].forEach((m, i) => assert.ok(text.startsWith(`${i + 1} 0 obj`, Number(m[1]))));
});
test("PDF lines wrap, and a long word is cut without losing letters", () => {
  const measure = (s) => s.length;
  assert.deepEqual(wrap("aa bb cc", 5, measure), ["aa bb", "cc"]);
  assert.deepEqual(wrap("abcdefg", 3, measure), ["abc", "def", "g"]);
  assert.deepEqual(wrap("", 3, measure), [""]);
});
test("month history: fixed and one-time apart, quiet months carried, nothing before the first record", () => {
  const history = [{ month: "2026-10", income: 1000, expenses: [{ amount: 300 }] }, { month: "2026-12", income: 2000, expenses: [] }];
  const list = monthHistory(history, [{ date: "2026-11-05", amount: 50 }], "2026-12-29");
  assert.deepEqual(list.map((m) => [m.month, m.income, m.fixed, m.once, m.spent, m.recorded]),
    [["2026-12", 2000, 0, 0, 0, true], ["2026-11", 1000, 300, 50, 350, false], ["2026-10", 1000, 300, 0, 300, true]]);
  assert.deepEqual(monthHistory([], [], "2026-12-29"), []);
});
test("the history reaches the reports: a past month, a year, the chart, categories and insights", () => {
  const history = [{ month: "2026-10", income: 1000, expenses: [{ amount: 300, category: "rent" }] },
    { month: "2026-12", income: 2000, expenses: [{ amount: 400, category: "rent" }] }];
  const oneTime = [{ date: "2026-11-05", amount: 50, category: "food" }];
  const months = monthHistory(history, oneTime, "2026-12-29");
  const sum = (kind, range) => periodItems(kind, range, { expenses: history[1].expenses, oneTime }, months, "2026-12-29")
    .reduce((s, e) => s + e.amount, 0);
  assert.equal(sum("month", periodRange("month", "2026-11-01")), 350);
  assert.equal(sum("year", periodRange("year", "2026-12-29")), 1050);
  assert.equal(sum("custom", periodRange("month", "2026-11-01")), 50);
  const series = mergeHistory(monthSeries(oneTime, [], "2026-12-29", 4), months);
  assert.deepEqual(series.map((m) => [m.spent, m.income, m.full]), [[null, null, false], [300, 1000, true], [350, 1000, true], [400, 2000, true]]);
  assert.deepEqual(compareCategories(spendingOf(months[1], oneTime), spendingOf(months[2], oneTime)).map((r) => [r.id, r.now, r.before, r.diff]),
    [["food", 50, 0, 50], ["rent", 300, 300, 0]]);
  const found = insights({ expenses: history[1].expenses, oneTime, contributions: [], plan: null, budgets: {},
    lastMonth: spendingOf(months[1], oneTime) }, "2026-12-29");
  assert.deepEqual(found.filter((i) => i.type.endsWith("All")).map((i) => [i.type, i.id, i.amount]), [["riseAll", "rent", 100]]);
});

test("a negative difference stays a number in Excel", () => {
  assert.equal(signedShekels(-150), "-1.50");

});