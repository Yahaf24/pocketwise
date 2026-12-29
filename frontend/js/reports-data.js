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
