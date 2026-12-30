// Several savings goals (D23): what each one needs every month and whether the budget holds them all.
// Each goal is judged by the same assess() as the single goal, so the rules and the suggestions are the same.
// Pure functions, money in integer agorot, dates as "YYYY-MM-DD".

import { ALREADY_ACHIEVED, FEASIBLE, NEEDS_UPDATED_INFO, assess, monthlySummary, totalContributed } from "./engine.js";

export const MAIN = "main";
export const MILESTONES = [25, 50, 75, 100];
export const DEFAULT_STYLE = { colour: "#4F46E5", icon: "other" };

/** The main goal (if there is one) and the others, as one list, the most important first. */
export function allGoals({ goal, contributions, mainStyle, extraGoals = [] }) {
  const main = goal ? [{ ...DEFAULT_STYLE, priority: 0, ...mainStyle, ...goal, id: MAIN, archived: false, contributions }] : [];
  return [...main, ...extraGoals]
    .map((g) => ({ ...g, saved: g.initialSaved + totalContributed(g.contributions) }))
    .sort((a, b) => a.priority - b.priority || (a.id === MAIN ? -1 : b.id === MAIN ? 1 : a.id.localeCompare(b.id)));
}

export const percentOf = (saved, target) => Math.min(100, Math.floor((100 * saved) / target));

/** The highest of 25/50/75/100 that was passed by going from `before` to `after` percent, or null. */
export const passedMilestone = (before, after) => MILESTONES.filter((m) => before < m && after >= m).at(-1) ?? null;

/** The day the goal was reached, or null when it was reached by its starting amount or not yet. */
export function completedOn({ target, initialSaved, contributions }) {
  let saved = initialSaved;
  if (saved >= target) return null;
  for (const c of [...contributions].sort((a, b) => a.date.localeCompare(b.date))) {
    saved += c.amount;
    if (saved >= target) return c.date;
  }
  return null;
}

const inMonth = (contributions, today) => totalContributed(contributions.filter((c) => c.date.startsWith(today.slice(0, 7))));

/**
 * The active goals against the month, by priority: each one gets what is left after the goals above it, so no
 * money is given to two goals. `need` is what a goal asks every month (the confirmed plan's amount for the main
 * goal when it is on track). A goal that does not get all of it carries the suggestions assess() makes for the
 * money that is left for it. Archived goals take no part.
 */
export function goalsPlan(goals, income, expenses, today, planMonthly = null) {
  const { balance } = monthlySummary(income, expenses);
  let used = 0;
  const rows = goals.filter((g) => !g.archived).map((goal) => {
    const own = { target: goal.target, saved: goal.saved, deadline: goal.deadline };
    const alone = assess(income, expenses, own, today);
    const need = alone.status === ALREADY_ACHIEVED ? 0 : (goal.id === MAIN && planMonthly) || alone.required_monthly || 0;
    const allocated = Math.min(need, Math.max(balance - used, 0));
    const short = need - allocated;
    const forThis = short ? assess(income - used, expenses, own, today) : null;
    used += allocated;
    return { goal, status: alone.status, percent: percentOf(goal.saved, goal.target), need, allocated, short,
      months: alone.months, suggestions: forThis && forThis.status !== FEASIBLE ? forThis : null,
      savedThisMonth: inMonth(goal.contributions, today) };
  });
  const need = rows.reduce((sum, row) => sum + row.need, 0);
  return { rows, balance, need, fits: need <= Math.max(balance, 0), short: Math.max(need - Math.max(balance, 0), 0),
    free: Math.max(balance - need, 0) };
}

/**
 * The light of one goal (D11), from its row in goalsPlan(): reached, needs a change (the free money doesn't cover
 * what it asks every month, after the goals above it, or its date is too close), or on track.
 */
export function goalState({ goal, status, short }) {
  if (goal.saved >= goal.target) return "celebrate";
  return status === NEEDS_UPDATED_INFO || short ? "off" : "on_track";
}

/**
 * What the goals beside the main one take from this month, for the home page and "is it worth buying?": each
 * one's monthly amount, or what was saved for it this month if that is more.
 */
export function otherSaving(goals, income, expenses, today) {
  const rows = goalsPlan(goals.filter((g) => g.id !== MAIN), income, expenses, today).rows;
  return rows.reduce((sum, row) => sum + Math.max(row.need, row.savedThisMonth), 0)
    + goals.filter((g) => g.id !== MAIN && g.archived).reduce((sum, g) => sum + inMonth(g.contributions, today), 0);
}
