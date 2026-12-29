// PocketWise Assistant (D25). Run: node --test "tests/js/*.test.js"
import { test } from "node:test";
import assert from "node:assert/strict";
import { overview, savingIdeas, savingPlan, struggles, topicOf, weekly, wishAdvice } from "../../frontend/js/assistant-data.js";

const today = "2026-12-30", deadline = "2027-10-30"; // ten whole months
const state = {
  income: 400000, goal: { name: "Laptop", target: 500000, initialSaved: 0, deadline }, contributions: [], plan: null,
  expenses: [{ name: "Rent", amount: 250000, kind: "essential", category: "rent" }, { name: "Fun", amount: 120000, kind: "flexible", category: "fun" }],
  rejections: [], fingerprint: "f", categoryBudgets: { fun: 100000 }, history: [], extraGoals: [], mainStyle: null,
  gifts: [{ id: "g", name: "Shoes", amount: 5000, date: "2026-12-28", category: "clothes" }],
  wishlist: [{ id: "w", name: "Bag", price: 1000, category: "other", priority: 1 }],
};

test("the numbers come from the user's data, and only flexible expenses are offered for cutting", () => {
  const o = overview(state, today);
  assert.deepEqual([o.balance, o.need, o.once, o.free], [30000, 50000, 5000, -25000]);
  const ideas = savingIdeas(state, today);
  assert.deepEqual(ideas.flexible, [{ name: "Fun", amount: 120000, saving: 24000 }]);
  assert.deepEqual(ideas.over, [{ id: "fun", amount: 20000 }]);
});

test("reasons and a plan by priority, without a suggestion that was rejected", () => {
  assert.deepEqual(struggles(state, today).reasons.map((r) => r.type), ["short", "goalShort", "once", "over", "nothingSaved"]);
  const plan = savingPlan(state, today);
  assert.deepEqual([plan.rows[0].allocated, plan.rows[0].short, plan.short], [30000, 20000, 20000]);
  assert.ok(plan.rows[0].later);
  assert.equal(savingPlan({ ...state, rejections: [{ type: "alt_a", fingerprint: "f" }] }, today).rows[0].later, null);
  assert.deepEqual(struggles({ ...state, goal: null }, today), { goals: 0, reasons: [] });
});

test("the week and the wishlist, changing nothing", () => {
  const before = JSON.stringify(state);
  assert.deepEqual(weekly(state, today), { spent: 5000, spentBefore: null, saved: 0, top: weekly(state, today).top });
  const budget = { income: state.income, expenses: state.expenses, goal: { target: 500000, saved: 0, deadline }, plan: null };
  assert.deepEqual(wishAdvice(state, budget, today).map((w) => [w.name, w.colour]), [["Bag", "orange"]] /* the goal wants more than is free, but ₪250 is still unspent */);
  assert.equal(JSON.stringify(state), before);
});

test("a typed question finds its topic in the three languages", () => {
  assert.deepEqual(["למה קשה לי?", "ابنِ لي خطة", "Where can I save?", "מה המצב שלי", "tell me a joke"].map(topicOf),
    ["struggles", "plan", "ideas", "overview", null]);
});
