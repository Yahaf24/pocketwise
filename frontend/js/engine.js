// The calculation engine in the browser (D8): the same rules as backend/pocketwise_engine/, which stays the reference.
// Both are checked against tests/vectors.json and compared on random budgets (tests/test_js_engine.py).
// Money is integer agorot, dates are "YYYY-MM-DD" strings, and results use the same key names as Python.
// Pure functions: no page, no network, no saving.

export const FEASIBLE = "feasible";
export const NOT_FEASIBLE = "not_feasible";
export const ALREADY_ACHIEVED = "already_achieved";
export const NEEDS_UPDATED_INFO = "needs_updated_info";
export const MAX_AMOUNT_AGOROT = 1_000_000_000; // ₪10,000,000 (D2)
const LAST_YEAR = 9999; // the last year a date can have, here and in the database

/** a / b rounded up, for whole a >= 0 and b > 0. Uses the remainder, so nothing is ever rounded by accident. */
function ceilDiv(a, b) {
  const rest = a % b;
  return rest === 0 ? a / b : (a - rest) / b + 1;
}

// ---------- months (D1) ----------
const parts = (iso) => iso.split("-").map(Number);
const daysInMonth = (year, month) =>
  month === 2 ? (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31;

/** start + n calendar months, clamped to the last day of the month (31 Jan + 1 = 28/29 Feb). null after year 9999. */
export function addMonths(start, n) {
  const [y, m, d] = parts(start);
  const index = m - 1 + n;
  const year = y + Math.floor(index / 12);
  if (year > LAST_YEAR) return null;
  const month = (index % 12) + 1;
  const day = Math.min(d, daysInMonth(year, month));
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Whole months from today until the deadline; partial months are not counted. Never negative. */
export function planningMonths(today, deadline) {
  if (deadline <= today) return 0;
  const [y1, m1] = parts(today), [y2, m2] = parts(deadline);
  let n = (y2 - y1) * 12 + (m2 - m1);
  while (n > 0 && addMonths(today, n) > deadline) n -= 1;
  return n;
}

// ---------- assessment (D2-D4) ----------
export function monthlySummary(income, expenses) {
  const sum = (kind) => expenses.filter((e) => e.kind === kind).reduce((total, e) => total + e.amount, 0);
  const essential = sum("essential"), flexible = sum("flexible");
  return { income, essential, flexible, total_expenses: essential + flexible, balance: income - essential - flexible };
}

/** Status of the goal { target, saved, deadline }, plus alternatives A/B/C when it is not feasible. */
export function assess(income, expenses, goal, today) {
  const summary = monthlySummary(income, expenses);
  const { balance, flexible } = summary;
  const remaining = Math.max(goal.target - goal.saved, 0);
  const months = planningMonths(today, goal.deadline);
  const result = { ...summary, target: goal.target, saved: goal.saved, remaining, months, required_monthly: null,
    monthly_remainder: null, status: null, alt_a: null, alt_b: null, alt_c: null };

  if (remaining === 0) return { ...result, status: ALREADY_ACHIEVED, required_monthly: 0, monthly_remainder: balance };
  if (months < 1) return { ...result, status: NEEDS_UPDATED_INFO };

  const required = ceilDiv(remaining, months);
  result.required_monthly = required;
  result.monthly_remainder = balance - required;
  if (balance * months >= remaining) return { ...result, status: FEASIBLE };
  return { ...result, status: NOT_FEASIBLE, alt_a: extendDeadline(balance, remaining, today),
    alt_b: adjustGoal(balance, goal.saved, months), alt_c: reduceFlexible(balance, required, flexible) };
}

function extendDeadline(balance, remaining, today) {
  if (balance <= 0) return { available: false, reason: "no_monthly_surplus" };
  const months = ceilDiv(remaining, balance);
  const deadline = addMonths(today, months);
  if (deadline === null) return { available: false, reason: "too_far" };
  const required = ceilDiv(remaining, months);
  return { available: true, months, deadline, required_monthly: required, monthly_remainder: balance - required };
}

function adjustGoal(balance, saved, months) {
  if (balance <= 0) return { available: false, reason: "no_monthly_surplus" };
  return { available: true, target: saved + balance * months, required_monthly: balance, monthly_remainder: 0 };
}

function reduceFlexible(balance, required, flexibleTotal) {
  const needed = required - balance;
  if (needed > flexibleTotal)
    return { available: false, reason: "not_enough_flexible_spending", reduction_needed: needed, flexible_total: flexibleTotal };
  return { available: true, reduction_needed: needed, flexible_total: flexibleTotal, monthly_remainder: 0 };
}

// ---------- savings (D7) ----------
/** A new list with the contribution { id, amount, date }, unless its id is already there (double-click protection). */
export function addContribution(contributions, contribution) {
  if (!Number.isSafeInteger(contribution.amount) || contribution.amount <= 0) throw new RangeError("the contribution must be more than 0");
  if (!contribution.id) throw new RangeError("missing contribution id");
  return contributions.some((c) => c.id === contribution.id) ? [...contributions] : [...contributions, { ...contribution }];
}

/** Sum of the contributions in agorot. Goal saved = initial amount + this total. */
export const totalContributed = (contributions) => contributions.reduce((total, c) => total + c.amount, 0);

// ---------- input and display (D2, D9, D11) ----------
/** Text such as "1,200.50" or "₪800" -> integer agorot, or null when it isn't a valid amount. */
export function parseAmount(text) {
  const match = /^(\d*)(?:\.(\d*))?$/.exec(String(text ?? "").replace(/[,₪$]/g, "").trim());
  if (!match || !(match[1] || match[2])) return null;
  const decimals = (match[2] ?? "").replace(/0+$/, "");
  if (decimals.length > 2) return null;
  const agorot = Number(match[1] || 0) * 100 + Number(decimals.padEnd(2, "0"));
  return agorot <= MAX_AMOUNT_AGOROT ? agorot : null;
}

const SYMBOLS = { ILS: "₪", USD: "$" };
/** Integer agorot -> "₪800", "₪1,234.50", "-₪200". Display only. */
export function formatMoney(agorot, currency = "ILS") {
  if (!Number.isSafeInteger(agorot)) throw new TypeError("formatMoney expects integer agorot");
  if (!Object.hasOwn(SYMBOLS, currency)) throw new RangeError(`Unsupported currency: ${currency}`);
  const abs = Math.abs(agorot), cents = abs % 100;
  const whole = String((abs - cents) / 100).replace(/\B(?=(\d{3})+$)/g, ",");
  return `${agorot < 0 ? "-" : ""}${SYMBOLS[currency]}${whole}${cents ? `.${String(cents).padStart(2, "0")}` : ""}`;
}

const LIGHTS = { [ALREADY_ACHIEVED]: "celebrate", [FEASIBLE]: "on_track", [NOT_FEASIBLE]: "off", [NEEDS_UPDATED_INFO]: "off" };
/** The goal light for an assess() status (D11). */
export function goalLight(status) {
  if (!Object.hasOwn(LIGHTS, status)) throw new RangeError(`Unknown status: ${status}`);
  return LIGHTS[status];
}
