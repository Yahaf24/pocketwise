// "Is it worth buying?" with several goals, and the wishlist (D24). Pure functions, money in integer agorot.
// Nothing here changes the budget: an expense is recorded only when the user confirms it.

import { addMonths, totalContributed } from "./engine.js";
import { goalsPlan } from "./goals-data.js";
import { advise } from "./purchase.js";

/**
 * This month's one-time expenses that come out of the free money. A purchase that has its own savings goal
 * (the same id) was paid from those savings first, so that part is not taken twice.
 */
export function spentFromFree(oneTime, goals, today) {
  return oneTime.filter((g) => g.date.startsWith(today.slice(0, 7)))
    .reduce((sum, g) => sum + Math.max(g.amount - (goals.find((goal) => goal.id === g.id)?.saved ?? 0), 0), 0);
}

/**
 * What buying at `price` would do this month. `budget` is what advise() takes and `goals` is allGoals().
 * colour: "green" fits the free money, "orange" would take from this month's saving, "red" would take from the
 * money for monthly expenses (or from money already saved this month), null without an income.
 * What is missing is taken from the least important goal that gets money, so the ones above it are not delayed;
 * `delay` is in months, null when it can't be calculated.
 */
export function checkPurchase(price, budget, goals, today, planMonthly = null) {
  const { expenses, spentOnce = 0 } = budget;
  const advice = advise(price, budget, today), { income } = advice;
  const before = advice.left, after = before - price;
  const month = today.slice(0, 7);
  const saved = goals.reduce((sum, g) => sum + totalContributed(g.contributions.filter((c) => c.date.startsWith(month))), 0);
  const room = income - advice.spent - spentOnce - saved;
  const colour = !income ? null : after >= 0 ? "green" : price <= room ? "orange" : "red";
  const short = Math.max(price - Math.max(before, 0), 0);
  const plan = goalsPlan(goals, budget.income, expenses, today, planMonthly);
  const open = plan.rows.filter((row) => row.goal.saved < row.goal.target);
  const last = open.filter((row) => row.allocated > 0).at(-1);
  const impact = open.map((row) => ({ goal: row.goal,
    delay: !short ? 0 : !last ? null : row === last ? Math.ceil(short / row.allocated) : row.allocated ? 0 : null }));
  const months = !income ? null : !short ? 0 : plan.free > 0 ? Math.ceil(short / plan.free) : null;
  return { income, essential: expenses.filter((e) => e.kind === "essential").reduce((sum, e) => sum + e.amount, 0),
    spent: advice.spent, saving: advice.saving, once: spentOnce, before, after, short, colour, impact, months,
    date: months === null ? null : addMonths(today, months) };
}

/** By importance (1 is the highest), then by name. A wish is bought when a one-time expense has its id. */
export function sortWishes(wishes, oneTime) {
  return wishes.map((w) => ({ ...w, bought: oneTime.some((g) => g.id === w.id) }))
    .sort((a, b) => a.bought - b.bought || a.priority - b.priority || a.name.localeCompare(b.name));
}
