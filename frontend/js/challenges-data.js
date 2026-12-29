// Saving challenges (D25): what a challenge asks and how far the user is, from what was really recorded.
// Pure functions, money in integer agorot, dates "YYYY-MM-DD". Nothing here changes the budget or the expenses.

export const TYPES = ["save", "flex", "count", "streak", "check"];
export const DAYS = { week: 7, month: 30 };
export const STREAK = 7;

export function addDays(date, n) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** The last day. A streak gets two weeks to reach seven days in a row, so one missed day is not the end. */
export const endOf = ({ type, period, start }) => addDays(start, (type === "streak" ? 14 : DAYS[period]) - 1);

/** The longest run of days in a row in a set of dates. */
export function longestRun(dates) {
  let best = 0, run = 0, previous = null;
  for (const date of [...new Set(dates)].sort()) {
    run = previous && addDays(previous, 1) === date ? run + 1 : 1;
    best = Math.max(best, run);
    previous = date;
  }
  return best;
}

const sum = (items) => items.reduce((total, item) => total + item.amount, 0);

/**
 * `oneTime` are the dated expenses, `savings` the dated savings of all goals. Returns { status, percent, current,
 * end, daysLeft, checkedToday }. status: "active", "done" or "missed". "flex" and "count" only look at flexible
 * expenses, so a challenge never asks to give up an essential one.
 */
export function progress(challenge, { oneTime, savings }, today) {
  const { type, start, target, checkins = [], completedOn } = challenge;
  const end = endOf(challenge), over = today > end, until = over ? end : today;
  const within = (date) => date >= start && date <= until;
  const flexible = oneTime.filter((e) => e.kind === "flexible" && within(e.date));
  const current = type === "save" ? sum(savings.filter((s) => within(s.date)))
    : type === "flex" ? sum(flexible)
    : type === "count" ? flexible.length
    : type === "streak" ? longestRun([...oneTime.map((e) => e.date), ...checkins].filter(within))
    : new Set(checkins.filter(within)).size;
  const limit = type === "flex" || type === "count"; // stay under it until the period ends
  const reached = limit ? over && current <= target : current >= target;
  const status = completedOn || reached ? "done" : over || (limit && current > target) ? "missed" : "active";
  const share = limit ? (daysBetween(start, until) + (over ? 1 : 0)) / (daysBetween(start, end) + 1) : current / target;
  return { status, current, end, percent: status === "done" ? 100 : Math.max(0, Math.min(99, Math.floor(100 * share))),
    daysLeft: over ? 0 : daysBetween(today, end) + 1, checkedToday: checkins.includes(today) };
}

/**
 * The starting number offered for a new challenge, and for "save" the most that makes sense: the part of the
 * free money that belongs to this period. max 0 means there is no free money, so no saving challenge.
 */
export function suggest(type, period, { balance, oneTime }, today) {
  const month = period === "month";
  if (type === "save") {
    const max = Math.max(0, month ? balance : Math.floor((balance * DAYS.week) / DAYS.month));
    return { target: Math.min(max, month ? 20000 : 5000), max };
  }
  const before = oneTime.filter((e) => e.kind === "flexible" && e.date < today && e.date >= addDays(today, -DAYS[period]));
  if (type === "flex") {
    const target = before.length ? Math.max(100, Math.round((sum(before) * 0.8) / 100) * 100) : month ? 40000 : 10000;
    return { target, max: 1_000_000_000 };
  }
  if (type === "count") return { target: before.length > 1 ? Math.min(before.length - 1, 30) : month ? 6 : 2, max: 100 };
  if (type === "streak") return { target: STREAK, max: STREAK };
  return { target: month ? 12 : 4, max: DAYS[period] };
}

// [id, how many completed challenges of which type are needed]
const BADGES = [["first", null, 1], ["save", "save", 1], ["flex", "flex", 1], ["count", "count", 1], ["streak", "streak", 1],
  ["personal", "personal", 1], ["three", null, 3], ["ten", null, 10]];

/** Every badge with the day it was earned (null while locked). Badges follow the saved completion dates. */
export function badges(challenges) {
  const done = challenges.filter((c) => c.completedOn).sort((a, b) => a.completedOn.localeCompare(b.completedOn));
  return BADGES.map(([id, type, needed]) => {
    const counted = done.filter((c) => !type || (type === "personal" ? Boolean(c.name) : c.type === type));
    return { id, earned: counted[needed - 1]?.completedOn ?? null };
  });
}
