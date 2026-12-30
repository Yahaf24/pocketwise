// "Is it worth buying?" (D16). Advice from the user's own budget: it suggests, and never decides or forbids
// (CLAUDE.md rule 9). Nothing is saved or sent anywhere.

import { assess, monthlySummary } from "./engine.js";

/**
 * What is left this month after expenses and saving, and what that says about this price. All agorot.
 * Saving is the goal's monthly amount (or the confirmed plan's), or what was actually saved this month if more.
 * "ok": it fits now. "wait": in `months` months of the usual spare money. "later": nothing is spare at the moment.
 */
export function advise(price, { income, expenses, goal, plan, savedThisMonth = 0, spentOnce = 0, earnedOnce = 0, otherSaving = 0 }, today) {
  const { total_expenses: spent, balance } = monthlySummary(income, expenses);
  const needed = goal ? plan?.monthly ?? assess(income, expenses, goal, today).required_monthly ?? 0 : 0;
  const saving = Math.max(needed, savedThisMonth) + otherSaving; // otherSaving: the goals beside the main one (D23)
  // earnedOnce: this month's one-time incomes (D28). They don't change what a usual month leaves.
  const numbers = { income: income + earnedOnce, spent, saving, left: balance + earnedOnce - saving - spentOnce };
  if (price <= numbers.left) return { ...numbers, kind: "ok", months: 0 };
  const usual = balance - needed - otherSaving;
  if (usual > 0) return { ...numbers, kind: "wait", months: Math.ceil(price / usual) };
  return { ...numbers, kind: "later", months: null };
}
