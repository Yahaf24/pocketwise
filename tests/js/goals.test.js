// Several savings goals (D23). Run: node --test "tests/js/*.test.js"
import { test } from "node:test";
import assert from "node:assert/strict";
import { allGoals, completedOn, goalsPlan, otherSaving, passedMilestone } from "../../frontend/js/goals-data.js";
import { advise } from "../../frontend/js/purchase.js";
import { createGuestStore } from "../../frontend/js/storage.js";

const today = "2026-12-29", deadline = "2027-10-29"; // ten whole months
const main = { name: "Laptop", target: 500000, initialSaved: 0, deadline };
const trip = { id: "t", name: "Trip", target: 800000, initialSaved: 0, deadline, priority: 1, archived: false, contributions: [] };
const expenses = [{ name: "Rent", amount: 200000, kind: "essential" }, { name: "Fun", amount: 100000, kind: "flexible" }];

test("each goal gets what is left after the ones above it, so no money is counted twice", () => {
  const goals = allGoals({ goal: main, contributions: [], extraGoals: [trip] });
  const plan = goalsPlan(goals, 400000, expenses, today);
  assert.deepEqual(plan.rows.map((r) => [r.goal.id, r.need, r.allocated, r.short]), [["main", 50000, 50000, 0], ["t", 80000, 50000, 30000]]);
  assert.deepEqual([plan.need, plan.fits, plan.short], [130000, false, 30000]);
  assert.equal(plan.rows[1].suggestions.alt_c.reduction_needed, 30000);
  assert.equal(plan.rows[1].suggestions.alt_b.target, 500000);
  const swapped = goalsPlan(allGoals({ goal: main, contributions: [], mainStyle: { priority: 1 }, extraGoals: [{ ...trip, priority: 0 }] }), 400000, expenses, today);
  assert.deepEqual(swapped.rows.map((r) => [r.goal.id, r.allocated]), [["t", 80000], ["main", 20000]]);
  assert.equal(goalsPlan(goals, 500000, expenses, today).fits, true);
  assert.equal(goalsPlan([...goals, { ...trip, id: "old", archived: true, saved: 0 }], 500000, expenses, today).rows.length, 2);
});

test("the other goals are set aside on the home page, and a single goal is unchanged", () => {
  const single = allGoals({ goal: main, contributions: [] });
  assert.equal(otherSaving(single, 400000, expenses, today), 0);
  const goals = allGoals({ goal: main, contributions: [], extraGoals: [{ ...trip, contributions: [{ id: "c", amount: 90000, date: "2026-12-02" }] }] });
  assert.equal(otherSaving(goals, 400000, expenses, today), 90000); // saved more this month than it asks
  const budget = { income: 500000, expenses, goal: { target: main.target, saved: 0, deadline }, plan: null };
  assert.equal(advise(0, budget, today).left, 150000);
  assert.equal(advise(0, { ...budget, otherSaving: 90000 }, today).left, 60000);
});

test("milestones and the day a goal was reached", () => {
  assert.deepEqual([passedMilestone(0, 24), passedMilestone(24, 25), passedMilestone(20, 80), passedMilestone(80, 100), passedMilestone(100, 100)],
    [null, 25, 75, 100, null]);
  const contributions = [{ amount: 60, date: "2026-03-01" }, { amount: 50, date: "2026-02-01" }];
  assert.equal(completedOn({ target: 100, initialSaved: 0, contributions }), "2026-03-01");
  assert.equal(completedOn({ target: 500, initialSaved: 0, contributions }), null);
});

test("guest mode: the old goal stays as it was, and archiving keeps its savings", async () => {
  const data = new Map();
  const store = createGuestStore({ getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) });
  // saved by the version with one goal
  data.set("pocketwise.guest.v1", JSON.stringify({ version: 1, income: 1, expenses: [], goal: main, contributions: [{ id: "a", amount: 5, date: "2026-12-01" }] }));
  assert.deepEqual(await store.getGoal(), main);
  assert.deepEqual(await store.listGoals(), { main: null, goals: [] });
  const own = { id: "g", name: "Trip", target: 100, initialSaved: 0, deadline, colour: "#112233", icon: "travel", priority: 1, archived: false };
  await store.saveGoal(own);
  await store.addGoalSaving("g", { id: "b", amount: 30, date: "2026-12-02" });
  await store.addGoalSaving("g", { id: "b", amount: 30, date: "2026-12-02" });
  await store.saveGoal({ ...own, name: "Holiday" });
  assert.deepEqual((await store.listGoals()).goals.map((g) => [g.name, g.contributions.length]), [["Holiday", 1]]);
  assert.equal((await store.listContributions()).length, 1);
  await store.archiveMainGoal("m");
  assert.equal(await store.getGoal(), null);
  const archived = (await store.listGoals()).goals.find((g) => g.id === "m");
  assert.deepEqual([archived.name, archived.archived, archived.contributions.map((c) => c.amount)], ["Laptop", true, [5]]);
});

test("each goal's light: reached, needs a change, or on track", async () => {
  const { goalState, goalsPlan: plan } = await import("../../frontend/js/goals-data.js");
  const goal = (id, saved) => ({ id, name: id, target: 600000, saved, deadline: "2027-06-01", archived: false, contributions: [] });
  const lights = plan([goal("main", 600000), goal("a", 0), goal("b", 0)], 150000, [], "2026-12-30").rows.map(goalState);
  assert.deepEqual(lights, ["celebrate", "on_track", "off"]);
});
