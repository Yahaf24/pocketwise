// Smart alerts (D30): what is worth telling the user now, from their own data. Pure calculation: it changes nothing.
// Alerts appear inside the app only. Nothing is sent (no push notifications).

import { MILESTONES } from "./goals-data.js";

const DAY = 86_400_000;
const BILL_DAYS = 3; // how early a bill is mentioned
const QUIET_DAYS = 7; // after this long without a dated expense, ask whether anything is missing

const utc = (iso) => Date.parse(`${iso}T00:00:00Z`);
const isoOf = (time) => new Date(time).toISOString().slice(0, 10);

/** The next date a bill of this day is paid, today included. A day past the month's end means its last day. */
export function nextDue(day, today) {
  const [year, month] = today.split("-").map(Number);
  const inMonth = (m) => Date.UTC(year, m, Math.min(day, new Date(Date.UTC(year, m + 1, 0)).getUTCDate()));
  const thisMonth = inMonth(month - 1);
  return isoOf(thisMonth >= utc(today) ? thisMonth : inMonth(month));
}

/**
 * `rows` are categoryRows(), `spent` and `income` are this month's totals, `goals` are allGoals(), all in agorot.
 * Each alert has an `id` that stays the same while it says the same thing, so a closed one stays closed.
 */
export function buildAlerts({ rows, spent, income, expenses, oneTime, goals }, today) {
  const month = today.slice(0, 7), alerts = [];
  if (income > 0 && spent > income) alerts.push({ id: `month:${month}`, type: "month", amount: spent - income });
  for (const row of rows) {
    if (row.status === "near" || row.status === "over") alerts.push({ id: `category:${row.id}:${row.status}:${month}`, type: "category", row });
  }
  for (const expense of expenses) {
    if (!expense.dueDay) continue;
    const date = nextDue(expense.dueDay, today), days = Math.round((utc(date) - utc(today)) / DAY);
    if (days <= BILL_DAYS) alerts.push({ id: `bill:${expense.id}:${date}`, type: "bill", name: expense.name, amount: expense.amount, days });
  }
  for (const goal of goals) {
    if (goal.archived || !goal.target) continue;
    const milestone = MILESTONES.filter((m) => (100 * goal.saved) / goal.target >= m).at(-1);
    if (milestone) alerts.push({ id: `goal:${goal.id}:${milestone}`, type: "goal", name: goal.name, milestone });
  }
  const recent = oneTime.some((e) => utc(today) - utc(e.date) < QUIET_DAYS * DAY);
  if (!recent && (expenses.length || income > 0)) alerts.push({ id: `update:${Math.floor(utc(today) / DAY / 7)}`, type: "update" });
  return alerts;
}
