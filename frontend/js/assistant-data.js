// PocketWise Assistant (D25): what it can say, worked out from the user's own data by the calculations the app
// already has. No AI service and no network. Pure functions that change nothing; money is integer agorot.

import { addMonths, monthlySummary, shouldShowSuggestion, totalContributed } from "./engine.js";
import { CATEGORIES } from "./category-chart.js";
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

/** This month's spending (monthly and one-time) by category, the biggest first, with each one's share. */
export function topSpending(state, today) {
  const items = monthSpending(state.expenses, state.gifts, today), all = total(items);
  return byCategory(items).filter((g) => g.amount > 0).slice(0, 3)
    .map((g) => ({ id: g.id, amount: g.amount, percent: Math.round((100 * g.amount) / all) }));
}

/** This month's spending in one category, and its planned budget if there is one. */
export function categorySpending(state, id, today) {
  const amount = total(monthSpending(state.expenses, state.gifts, today).filter((e) => (e.category ?? "other") === id));
  return { id, amount, planned: state.categoryBudgets[id] > 0 ? state.categoryBudgets[id] : null };
}

/** When each goal would be reached by putting aside every month what the budget gives it. */
export function goalDates(state, today) {
  return goalsOf(state, today).result.rows.map((row) => {
    const { name, target, saved, deadline } = row.goal;
    if (saved >= target) return { name, type: "done" };
    if (row.status === "needs_updated_info") return { name, type: "deadline" };
    if (!row.allocated) return { name, type: "unknown" };
    const date = addMonths(today, Math.ceil((target - saved) / row.allocated));
    return date ? { name, type: "date", monthly: row.allocated, date, late: row.short ? deadline : null }
      : { name, type: "unknown" };
  });
}

/** The check of the home page's purchase tool, for a price written in a question. */
export function purchaseAdvice(price, state, budget, today) {
  const { goals, planMonthly } = goalsOf(state, today);
  return checkPurchase(price, { ...budget, spentOnce: spentFromFree(state.gifts, goals, today) }, goals, today, planMonthly);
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

// Everyday words for the common categories, beside their full names. "אוכל" also means "I can", so only "על אוכל".
const CATEGORY_WORDS = [
  ["food", /מזון|סופר\b|סופרמרקט|(על\s+|ל)ה?אוכל(?![\u05D0-\u05EA])|الأكل|أكل|اكل|طعام|\bfood\b|grocer/i],
  ["restaurants", /מסעד|בתי קפה|קפה|مطاعم|مطعم|قهوة|restaurant|coffee|cafe/i],
  ["rent", /שכר דירה|שכירות|إيجار|ايجار|\brent\b/i],
  ["utilities", /חשמל|חשבונות|كهرباء|فواتير|utilit|electricity|bills/i],
  ["transport", /תחבורה|אוטובוס|דלק|مواصلات|وقود|بنزين|transport|\bbus\b|fuel/i],
  ["tuition", /שכר לימוד|قسط|رسوم الدراسة|tuition/i],
  ["clothes", /בגדים|ביגוד|נעליים|ملابس|أواعي|clothes|clothing|shoes/i],
  ["fun", /בילוי|ترفيه|طلعات|going out|\bfun\b/i],
  ["subscriptions", /מנוי|اشتراك|subscription/i],
];

/** The category a question names: by its own name (also the user's own categories), or by an everyday word. */
export function categoryIn(text) {
  const lower = text.toLowerCase();
  const named = CATEGORIES.find(([id, name]) => id !== "other" && name.length > 2 && lower.includes(name.toLowerCase()));
  return named?.[0] ?? CATEGORY_WORDS.find(([, words]) => words.test(text))?.[0] ?? null;
}

/** The price written in a question, in agorot: the largest number in it, or null. */
export function priceIn(text) {
  const plain = text.replace(/[\u0660-\u0669]/g, (d) => d.charCodeAt(0) - 0x660).replace(/(\d),(?=\d{3})/g, "$1");
  const prices = (plain.match(/\d+(\.\d{1,2})?/g) ?? []).map((n) => Math.round(Number(n) * 100))
    .filter((n) => n > 0 && n <= 1_000_000_000);
  return prices.length ? Math.max(...prices) : null;
}

const BUY = /לקנות|קני|רכיש|اشتري|أشتري|شراء|\bbuy\b|purchase|afford/i;
const WISHLIST = /משאל|أمني|wish/i;
const SPENDING = /כמה|מוציא|הוצאתי|הוצאות|كم|قديش|أصرف|اصرف|صرفت|how much|spen[dt]/i;

// The order matters: the first that fits wins.
const TOPICS = [
  ["buy", (text) => BUY.test(text) && !WISHLIST.test(text) && priceIn(text) !== null],
  ["wishes", /משאל|לקנות|קני|רכיש|أمني|اشتري|أشتري|شراء|wish|buy|purchase/i],
  ["struggles", /למה|קשה|מתקשה|לא מצליח|لماذا|ليش|صعب|why|struggl|hard/i],
  ["plan", /תוכנית|תכנית|خطة|خطه|plan/i],
  ["when", /מתי|متى|إيمتى|ايمتى|امتى|\bwhen\b/i],
  ["week", /שבוע|أسبوع|اسبوع|week/i],
  ["month", /תובנ|החודשי|رؤى|insight/i],
  ["ideas", /לחסוך|לצמצם|להוריד|أوفر|اوفر|توفير|save|saving|cut|reduce/i],
  ["top", /הכי הרבה|הכי גדול|ההוצאה הגדולה|(ماذا|شو|وين|أين).*(أكثر|اكثر|أكتر)|أكبر (مصروف|مصاريف|فئة)|\bmost\b|biggest/i],
  ["category", (text) => SPENDING.test(text) && categoryIn(text) !== null],
  ["overview", /מצב|תקציב|כמה|وضع|ميزاني|كم|budget|status|money|how much/i],
];
/** Which of the ready questions a typed one is closest to, or null. */
export const topicOf = (text) =>
  TOPICS.find(([, fits]) => (typeof fits === "function" ? fits(text) : fits.test(text)))?.[0] ?? null;
