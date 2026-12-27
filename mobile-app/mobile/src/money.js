export const shekel = (cents) => '₪' + (cents / 100).toLocaleString('he-IL', { maximumFractionDigits: 2 });
export const toCents = (s) => {
  const n = Number(String(s).replace(',', '.').trim());
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
};
// Local calendar date (not UTC), so a purchase just after midnight lands on the right day.
export const today = (d = new Date()) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
export const thisMonth = () => today().slice(0, 7);
export const reachedGoal = (savedBefore, savedAfter, target) => savedBefore < target && savedAfter >= target;

// What is left to spend this month, and per day until it ends (today included). All amounts in agorot.
// With income: income - expenses - money set aside for savings - recurring charges still to come.
// With a total budget too, the stricter of the two wins. With neither, available is null.
export function dailyBudget({ income = 0, expense = 0, budget = null, savingsGoal = null, saved = 0, pending = 0, date = new Date() }) {
  const daysInMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  const daysLeft = daysInMonth - date.getDate() + 1;
  const limits = [];
  if (income > 0) limits.push(income - expense - Math.max(savingsGoal || 0, saved) - pending);
  if (budget != null) limits.push(budget - expense - pending);
  const available = limits.length ? Math.min(...limits) : null;
  return { available, daysLeft, daily: available > 0 ? Math.floor(available / daysLeft) : 0 };
}

// How a purchase would change what is left this month. available may be zero or negative.
export function afford(price, { available, daysLeft }) {
  const after = available - price;
  const percent = available > 0 ? Math.round((price / available) * 1000) / 10 : null;
  const verdict = after < 0 ? 'no' : percent > 50 ? 'careful' : 'yes';
  return { after, percent, verdict, dailyAfter: after > 0 ? Math.floor(after / daysLeft) : 0 };
}

// "6/2027" -> "2027-06-30" (end of that month). null if malformed, in the past, or over 30 years ahead.
export function parseMonth(text, date = new Date()) {
  const m = /^\s*(\d{1,2})\s*[/.\-]\s*(\d{4})\s*$/.exec(String(text));
  if (!m) return null;
  const month = Number(m[1]);
  const year = Number(m[2]);
  const ahead = (year - date.getFullYear()) * 12 + month - (date.getMonth() + 1);
  if (month < 1 || month > 12 || ahead < 0 || ahead > 360) return null;
  return today(new Date(year, month, 0));
}

export const monthLabel = (iso) => iso.slice(5, 7) + '/' + iso.slice(0, 4);

// How much to put aside each month (whole shekels, rounded up) to reach the goal by its date.
// The current month counts. null when there is no date or nothing left to save.
export function monthlyNeeded({ target_cents, saved_cents, target_date }, date = new Date()) {
  const left = target_cents - saved_cents;
  if (!target_date || left <= 0) return null;
  const months = (Number(target_date.slice(0, 4)) - date.getFullYear()) * 12 + Number(target_date.slice(5, 7)) - (date.getMonth() + 1) + 1;
  if (months < 1) return { overdue: true, months: 0, cents: left };
  return { overdue: false, months, cents: Math.min(left, Math.ceil(left / months / 100) * 100) };
}
