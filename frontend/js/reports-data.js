// The calculations of the reports screen (D21). Dates are "YYYY-MM-DD" text, money is integer agorot.
// Only what was recorded is counted: nothing is estimated for days or months with no records.

const iso = (date) => date.toISOString().slice(0, 10);
const utc = (year, month, day) => new Date(Date.UTC(year, month, day));
const parts = (text) => { const [y, m, d] = text.split("-").map(Number); return [y, m - 1, d]; };

/** The first and last day of the week (from Sunday), month or year that holds `today`. */
export function periodRange(kind, today) {
  const [y, m, d] = parts(today);
  if (kind === "week") {
    const sunday = d - utc(y, m, d).getUTCDay();
    return { from: iso(utc(y, m, sunday)), to: iso(utc(y, m, sunday + 6)) };
  }
  if (kind === "year") return { from: `${y}-01-01`, to: `${y}-12-31` };
  return { from: iso(utc(y, m, 1)), to: iso(utc(y, m + 1, 0)) };
}

/** The period just before: the previous month or year, otherwise the same number of days. */
export function previousRange(kind, { from, to }) {
  const [y, m, d] = parts(from);
  if (kind === "month") return { from: iso(utc(y, m - 1, 1)), to: iso(utc(y, m, 0)) };
  if (kind === "year") return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` };
  const days = (utc(...parts(to)) - utc(y, m, d)) / 86_400_000 + 1;
  return { from: iso(utc(y, m, d - days)), to: iso(utc(y, m, d - 1)) };
}

export const inRange = (items, { from, to }) => items.filter((item) => item.date >= from && item.date <= to);
export const total = (items) => items.reduce((sum, item) => sum + item.amount, 0);

/** This month's spending: every monthly expense plus the one-time ones dated this month. */
export const monthSpending = (expenses, oneTime, today) => [...expenses, ...inRange(oneTime, periodRange("month", today))];

/** null when the earlier period has no records, so there is nothing to compare with. */
export function change(now, before) {
  if (!before.length) return null;
  const earlier = total(before), diff = total(now) - earlier;
  return { diff, percent: earlier ? Math.round((100 * diff) / earlier) : null };
}

/** [{ id, amount, items }] of each category that has spending, the biggest first. */
export function byCategory(items) {
  const groups = new Map();
  for (const item of items) {
    const id = item.category ?? "other";
    groups.set(id, [...(groups.get(id) ?? []), item]);
  }
  return [...groups].map(([id, list]) => ({ id, amount: total(list), items: list })).sort((a, b) => b.amount - a.amount);
}

/** Search by part of the name, category and amount range. An empty filter lets everything through. */
export function filterItems(items, { text = "", category = "", min = null, max = null }) {
  const wanted = text.trim().toLowerCase();
  return items.filter((e) => e.name.toLowerCase().includes(wanted) && (!category || (e.category ?? "other") === category)
    && (min === null || e.amount >= min) && (max === null || e.amount <= max));
}

/** The current month in one place. `planned` is null without a confirmed plan. */
export function monthSummary({ income, expenses, oneTime, contributions, plan }, today) {
  const spent = total(monthSpending(expenses, oneTime, today));
  const saved = total(inRange(contributions, periodRange("month", today)));
  return { income, spent, saved, planned: plan?.monthly ?? null, left: income - spent - saved };
}

/**
 * The last `count` months, oldest first. `spent` (one-time expenses) and `saved` are null in months before the
 * first record of that kind: nothing is known about them, which is not the same as zero.
 */
export function monthSeries(oneTime, contributions, today, count = 6) {
  const [y, m] = parts(today);
  const first = (items) => items.map((item) => item.date).sort()[0];
  const starts = { spent: first(oneTime), saved: first(contributions) };
  return Array.from({ length: count }, (_, i) => {
    const range = periodRange("month", iso(utc(y, m - (count - 1 - i), 1)));
    const sum = (items, start) => (start && start <= range.to ? total(inRange(items, range)) : null);
    return { ...range, spent: sum(oneTime, starts.spent), saved: sum(contributions, starts.saved) };
  });
}

/**
 * Month by month from the first record, newest first (D22). A month without its own record had no change, so it
 * carries the one before it (`recorded` is false). Months before the first record are not listed at all.
 */
export function monthHistory(history, oneTime, today, count = 12, incomes = []) {
  const records = [...history].sort((a, b) => a.month.localeCompare(b.month));
  if (!records.length) return [];
  const [y, m] = parts(today), list = [];
  for (let back = 0; back < count; back += 1) {
    const range = periodRange("month", iso(utc(y, m - back, 1))), month = range.from.slice(0, 7);
    const record = records.findLast((r) => r.month <= month);
    if (!record) break;
    const fixed = total(record.expenses), once = total(inRange(oneTime, range));
    // `income` is all of the month's income; `base` is the fixed part that was saved, the one that can be corrected.
    const extra = total(inRange(incomes.filter((i) => i.kind === "once"), range));
    list.push({ month, ...range, income: record.income + extra, base: record.income, expenses: record.expenses, fixed, once, spent: fixed + once,
      recorded: record.month === month });
  }
  return list;
}

/** Everything spent in a month of the history: its fixed expenses and its dated ones. */
export const spendingOf = (month, oneTime) =>
  [...month.expenses.map((e) => ({ ...e, month: month.month })), ...inRange(oneTime, month)];

/**
 * What a report of this period holds. Fixed expenses have no date: the current month takes them as they are now,
 * a past month and a year take them from the history (D22), and a week or a date range holds dated ones only.
 */
export function periodItems(kind, range, { expenses, oneTime }, months, today) {
  if (kind === "month") {
    if (range.from === periodRange("month", today).from) return monthSpending(expenses, oneTime, today);
    const record = months.find((m) => m.from === range.from);
    return record ? spendingOf(record, oneTime) : inRange(oneTime, range);
  }
  if (kind !== "year") return inRange(oneTime, range);
  const fixed = months.filter((m) => m.from >= range.from && m.to <= range.to)
    .flatMap((m) => m.expenses.map((e) => ({ ...e, month: m.month })));
  return [...fixed, ...inRange(oneTime, range)];
}

/** The chart months with what the history adds: income and everything spent. `once` stays the dated ones. */
export const mergeHistory = (series, months) => series.map((m) => {
  const record = months.find((r) => r.from === m.from);
  return { ...m, once: m.spent, spent: record ? record.spent : m.spent, income: record ? record.income : null, full: Boolean(record) };
});

/** Each category of either list with both amounts, the biggest change first. */
export function compareCategories(now, before) {
  const amounts = (items) => new Map(byCategory(items).map((group) => [group.id, group.amount]));
  const a = amounts(now), b = amounts(before);
  return [...new Set([...a.keys(), ...b.keys()])].map((id) => {
    const current = a.get(id) ?? 0, earlier = b.get(id) ?? 0, diff = current - earlier;
    return { id, now: current, before: earlier, diff, percent: earlier ? Math.round((100 * diff) / earlier) : null };
  }).sort((x, y2) => Math.abs(y2.diff) - Math.abs(x.diff));
}

/** Categories whose spending went up or down, the biggest change first. Empty without earlier records. */
export const categoryChanges = (now, before) => (before.length
  ? compareCategories(now, before).filter((row) => row.diff).map(({ id, diff, percent }) => ({ id, diff, percent })) : []);

/** What can be said about this month from what was recorded. Each item is { type, id?, amount?, percent? }. */
export function insights({ expenses, oneTime, contributions, plan, budgets, lastMonth }, today) {
  const range = periodRange("month", today), before = previousRange("month", range);
  const items = monthSpending(expenses, oneTime, today), spent = total(items);
  const saved = total(inRange(contributions, range));
  const list = [];
  if (plan) list.push(saved >= plan.monthly ? { type: "planReached", amount: saved } : { type: "planLeft", amount: plan.monthly - saved });
  else if (saved) list.push({ type: "saved", amount: saved });
  // With last month in the history, everything spent is compared; without it, only the dated expenses.
  const [current, earlier] = lastMonth ? [items, lastMonth] : [inRange(oneTime, range), inRange(oneTime, before)];
  const compared = change(current, earlier), all = lastMonth ? "All" : "";
  if (compared?.diff < 0) list.push({ type: `spentLess${all}`, amount: -compared.diff });
  const rise = categoryChanges(current, earlier).find((row) => row.diff > 0);
  if (rise) list.push({ type: `rise${all}`, id: rise.id, amount: rise.diff });
  const groups = byCategory(items);
  if (spent) list.push({ type: "top", id: groups[0].id, amount: groups[0].amount, percent: Math.round((100 * groups[0].amount) / spent) });
  for (const group of groups) {
    const planned = budgets[group.id];
    if (planned > 0 && group.amount > planned) list.push({ type: "over", id: group.id, amount: group.amount - planned });
  }
  const flexible = total(items.filter((e) => e.kind === "flexible"));
  if (flexible) list.push({ type: "flexible", amount: flexible, percent: Math.round((100 * flexible) / spent) });
  return list;
}