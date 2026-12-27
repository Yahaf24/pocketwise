import { api } from './api';
import { dailyBudget, thisMonth } from './money';

// This month's numbers and what is left to spend. Shared by the home and "can I afford it" screens.
export async function loadSummary() {
  const m = thisMonth();
  const [ins, st, rec] = await Promise.all([api('GET', '/api/insights?month=' + m), api('GET', '/api/settings'), api('GET', '/api/recurring')]);
  // The server charges recurring expenses by UTC day, so "still to come" uses the same day.
  const day = new Date().getUTCDate();
  const pending = rec.filter((r) => r.active && r.day_of_month > day).reduce((a, r) => a + r.amount_cents, 0);
  const d = dailyBudget({ income: ins.income_cents, expense: ins.expense_cents, budget: st.monthly_budget_cents, savingsGoal: st.monthly_savings_cents, saved: ins.saved_cents, pending });
  return { ins, st, pending, d };
}
