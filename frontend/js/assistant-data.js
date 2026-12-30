// PocketWise Assistant (D25): what it can say, worked out from the user's own data by the calculations the app
// already has. No AI service and no network. Pure functions that change nothing; money is integer agorot.

import { monthlySummary, shouldShowSuggestion, totalContributed } from "./engine.js";
import { allGoals, goalsPlan } from "./goals-data.js";
import { byCategory, inRange, insights, monthHistory, monthSpending, periodRange, previousRange, spendingOf, total }
  from "./reports-data.js";
import { checkPurchase, sortWishes, spentFromFree } from "./wishlist-data.js";
import { earnedInMonth } from "./storage.js";

const CUT = 0.2; // the share of a flexible expense shown as an example of a saving

function goalsOf(state, today) {
  const goals = allGoals(state);
  const planMonthly = state.onPlan ? state.plan.monthly : null;
  return { goals, result: goalsPlan(goals, state.income, state.expenses, today, planMonthly), planMonthly };
}

export function overview(state, today) {
  const summary = monthlySummary(state.income, state.expenses);
  const { goals, result } = goalsOf(state, today);
  const month = periodRange("month", today);
  const earned = earnedInMonth(state.incomes, today);
  return { ...summary, income: summary.income + earned, once: total(inRange(state.gifts, month)),
    saved: total(inRange(goals.flatMap((g) => g.contributions), month)), need: result.need,
    free: summary.balance + earned - result.need - spentFromFree(state.gifts, goals, today) };
}

/** Where saving is possible: flexible expenses only (rule 3), the biggest first, and categories over their budget. */
export function savingIdeas(state, today) {
  const flexible = state.expenses.filter((e) => e.kind === "flexible" && e.amount > 0).sort((a, b) => b.amount - a.amount)
    .slice(0, 3).map((e) => ({ name: e.name, amount: e.amount, saving: Math.round(e.amount * CUT / 100) * 100 }));
  const over = byCategory(monthSpending(state.expenses, state.gifts, today))
    .filter((g) => state.categoryBudgets[g.id] > 0 && g.amount > state.categoryBudgets[g.id])
    .map((g) => ({ id: g.id, amount: g.amount - state.categoryBudgets[g.id] }));
  return { flexible, over, total: flexible.reduce((sum, e) => sum + e.saving, 0), percent: CUT * 100 };
}

/** Why the goals are hard to reach, only with reasons the data shows. */
export function struggles(state, today) {
  const { goals, result } = goalsOf(state, today);
  if (!result.rows.length) return { goals: 0, reasons: [] };
  const o = overview(state, today), reasons = [];
  if (!state.income) reasons.push({ type: "noIncome" });
  else if (o.balance <= 0) reasons.push({ type: "noBalance", amount: -o.balance });
  else if (!result.fits) reasons.push({ type: "short", amount: result.short, need: result.need, balance: o.balance });
  for (const row of result.rows) {
    if (row.status === "needs_updated_info") reasons.push({ type: "deadline", name: row.goal.name });
    else if (row.short && state.income && o.balance > 0) reasons.push({ type: "goalShort", name: row.goal.name, amount: row.short });
  }
  if (o.once) reasons.push({ type: "once", amount: o.once });
  for (const { id, amount } of savingIdeas(state, today).over) reasons.push({ type: "over", id, amount });
  const open = result.rows.filter((row) => row.goal.saved < row.goal.target);
  if (open.length && !totalContributed(inRange(goals.flatMap((g) => g.contributions), periodRange("month", today))))
    reasons.push({ type: "nothingSaved" });
  return { goals: result.rows.length, reasons };
}

/** By priority, what each goal gets each month. A suggestion the user rejected for the main goal stays hidden (D5). */
export function savingPlan(state, today) {
  const { result } = goalsOf(state, today);
  const shown = (row, type) => row.suggestions?.[type]?.available
    && (row.goal.id !== "main" || shouldShowSuggestion(type, state.fingerprint, state.rejections));
  const rows = result.rows.filter((row) => row.goal.saved < row.goal.target).map((row) => ({
    name: row.goal.name, need: row.need, allocated: row.allocated, short: row.short, months: row.months,
    later: row.short && shown(row, "alt_a") ? row.suggestions.alt_a.deadline : null,
    smaller: row.short && shown(row, "alt_b") ? row.suggestions.alt_b.target : null,
  }));
  const flexible = total(state.expenses.filter((e) => e.kind === "flexible"));
  return { rows, need: result.need, balance: result.balance, short: result.short, free: result.free, flexible };
}

export function wishAdvice(state, budget, today) {
  const { goals, planMonthly } = goalsOf(state, today);
  const now = { ...budget, spentOnce: spentFromFree(state.gifts, goals, today) };
  return sortWishes(state.wishlist ?? [], state.gifts).filter((w) => !w.bought).map((w) => {
    const { colour, months, date } = checkPurchase(w.price, now, goals, today, planMonthly);
    return { name: w.name, price: w.price, colour, months, date };
  });
}

/** The last 7 days against the 7 before. Monthly expenses have no date, so only dated records are counted. */
export function weekly(state, today) {
  const [y, m, d] = today.split("-").map(Number);
  const range = { from: new Date(Date.UTC(y, m - 1, d - 6)).toISOString().slice(0, 10), to: today };
  const before = previousRange("week", range);
  const contributions = allGoals(state).flatMap((g) => g.contributions);
  const earlier = inRange(state.gifts, before);
  return { spent: total(inRange(state.gifts, range)), spentBefore: earlier.length ? total(earlier) : null,
    saved: total(inRange(contributions, range)), top: byCategory(inRange(state.gifts, range))[0] ?? null };
}

export function monthly(state, today) {
  const previous = previousRange("month", periodRange("month", today)).from.slice(0, 7);
  const record = monthHistory(state.history ?? [], state.gifts, today).find((m) => m.month === previous);
  return insights({ expenses: state.expenses, oneTime: state.gifts, contributions: allGoals(state).flatMap((g) => g.contributions),
    plan: state.plan, budgets: state.categoryBudgets, lastMonth: record ? spendingOf(record, state.gifts) : null }, today);
}

const TOPICS = [
  ["wishes", /משאל|לקנות|קני|רכיש|أمني|اشتري|شراء|wish|buy|purchase/i],
  ["struggles", /למה|קשה|מתקשה|לא מצליח|لماذا|ليش|صعب|why|struggl|hard/i],
  ["plan", /תוכנית|תכנית|خطة|خطه|plan/i],
  ["week", /שבוע|أسبوع|اسبوع|week/i],
  ["month", /תובנ|החודשי|رؤى|insight/i],
  ["ideas", /לחסוך|לצמצם|להוריד|أوفر|اوفر|توفير|save|saving|cut|reduce/i],
  ["overview", /מצב|תקציב|כמה|وضع|ميزاني|كم|budget|status|money|how much/i],
];
/** Which of the ready questions a typed one is closest to, or null. */
export const topicOf = (text) => TOPICS.find(([, words]) => words.test(text))?.[0] ?? null;
