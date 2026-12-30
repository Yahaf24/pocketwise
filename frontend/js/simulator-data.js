// "What if?" (D29): how possible changes would move the budget and a goal. Pure calculation in whole agorot:
// it reads the budget and returns numbers, and never changes or saves anything.

import { addMonths, monthlySummary, planningMonths } from "./engine.js";
import { MAIN, goalsPlan } from "./goals-data.js";

/** The expenses with each cut applied. Only flexible ones are reduced (rule 3), and never below zero. */
export const withCuts = (expenses, cuts = {}) => expenses.map((e) => (e.kind === "flexible" && cuts[e.id] > 0
  ? { ...e, amount: Math.max(e.amount - cuts[e.id], 0) } : e));

/**
 * The month and one goal as they would be. The goal gets what is free after the goals above it in priority.
 * A purchase is money that doesn't go to the goal, so it is added to what is still to be saved.
 * `months` is null when nothing is left for the goal, or there is no goal; 0 when it is already reached.
 */
function picture({ income, expenses, goals, goalId, purchase, planMonthly }, today) {
  const { total_expenses: spent, balance } = monthlySummary(income, expenses);
  const result = { income, spent, free: balance, available: null, months: null, date: null, state: null };
  const rows = goalsPlan(goals, income, expenses, today, planMonthly).rows;
  const index = rows.findIndex((row) => row.goal.id === goalId);
  if (index < 0) return result;
  const above = rows.slice(0, index).reduce((sum, row) => sum + row.need, 0);
  const available = Math.max(balance - above, 0);
  const { target, saved, deadline } = rows[index].goal;
  if (saved >= target) return { ...result, available, months: 0, state: "celebrate" };
  const remaining = target - saved + purchase;
  const months = available ? Math.ceil(remaining / available) : null;
  const left = planningMonths(today, deadline);
  return { ...result, available, months, date: months === null ? null : addMonths(today, months),
    state: months !== null && left >= 1 && months <= left ? "on_track" : "off" };
}

/**
 * Now against after the changes. `changes` = { incomeChange (may be negative), cuts: {expense id: amount}, purchase }.
 * `earlier` is how many months sooner the goal is reached (negative: later), null when it can't be compared.
 */
export function simulate({ income, expenses, goals, goalId = MAIN, planMonthly = null }, changes, today) {
  const { incomeChange = 0, cuts = {}, purchase = 0 } = changes;
  const now = picture({ income, expenses, goals, goalId, purchase: 0, planMonthly }, today);
  // A confirmed plan's amount belongs to today's budget, so the changed budget is calculated without it.
  const changed = Boolean(incomeChange) || Object.values(cuts).some((c) => c > 0);
  const after = picture({ income: Math.max(income + incomeChange, 0), expenses: withCuts(expenses, cuts), goals, goalId,
    purchase, planMonthly: changed ? null : planMonthly }, today);
  const earlier = now.months === null || after.months === null ? null : now.months - after.months;
  return { now, after, earlier };
}
