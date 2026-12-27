// Turns this user's numbers into in-app alerts. Pure, so the rules can be tested without a database.
// All dates are UTC, like the rest of the server. Amounts are in agorot.
const DAY_MS = 86400000;

function buildAlerts({ now, prefs, budget, income, expense, recurring, savedWeek, savedPrevWeek, lastEntry, categories }) {
  const out = [];
  const day = now.getUTCDate();
  const daysInMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();

  const base = budget > 0 ? budget : income;
  if (prefs.notify_budget && base > 0 && expense * 100 >= base * 80) {
    out.push({ type: expense > base ? 'budget_over' : 'budget_near', of: budget > 0 ? 'budget' : 'income', percent: Math.floor((expense / base) * 100), days_left: daysInMonth - day + 1 });
  }
  if (prefs.notify_recurring) {
    for (const r of recurring) {
      if (!r.active) continue;
      // Today's charge is already recorded, so look for the next one.
      const inDays = r.day_of_month > day ? r.day_of_month - day : r.day_of_month + daysInMonth - day;
      if (inDays <= 3) out.push({ type: 'recurring_soon', name: r.name, amount_cents: r.amount_cents, in_days: inDays });
    }
  }
  if (prefs.notify_spending) {
    // Same days of this month and last month; ignore tiny categories (under 50 shekels).
    for (const c of categories) {
      if (c.previous >= 5000 && c.current * 100 >= c.previous * 130) {
        out.push({ type: 'category_up', category_id: c.category_id, percent: Math.round((c.current / c.previous - 1) * 100) });
      }
    }
  }
  if (prefs.notify_savings && savedWeek > 0 && savedPrevWeek >= 0 && savedWeek > savedPrevWeek) {
    out.push({ type: 'savings_up', more_cents: savedWeek - savedPrevWeek });
  }
  if (prefs.notify_inactive && lastEntry) {
    const days = Math.floor((now - lastEntry) / DAY_MS);
    if (days >= 3) out.push({ type: 'inactive', days });
  }
  return out;
}

module.exports = { buildAlerts };
