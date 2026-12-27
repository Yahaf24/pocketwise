// Weekly saving challenges, points and medals. Pure, so the rules can be tested without a database.
// Days are 'YYYY-MM-DD' strings in Israel time. Weeks run Sunday to Saturday.
const POINTS = 100;
const SAVE_GOAL = 10000; // 100 shekels in agorot
const MEDALS = [{ id: 'bronze', at: 100 }, { id: 'silver', at: 500 }, { id: 'gold', at: 1500 }];

const today = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const weekStart = (day) => addDays(day, -new Date(day + 'T00:00:00Z').getUTCDay());

// Days in a row, inside the week, that end on the last day passed (or the day before, if nothing was entered yet).
function streak(days, start, end) {
  let d = days.has(end) ? end : addDays(end, -1);
  let n = 0;
  while (d >= start && days.has(d)) { n++; d = addDays(d, -1); }
  return n;
}

// checkins and entryDays are arrays of days; deposits are { day, amount } changes to goal balances.
function weekProgress(start, end, { checkins, deposits, entryDays }) {
  const inWeek = (d) => d >= start && d <= end;
  const saved = deposits.filter((x) => inWeek(x.day)).reduce((a, x) => a + x.amount, 0);
  return [
    { id: 'no_delivery', progress: new Set(checkins.filter(inWeek)).size, goal: 7 },
    { id: 'save_extra', progress: Math.max(0, Math.min(saved, SAVE_GOAL)), goal: SAVE_GOAL },
    { id: 'log_streak', progress: streak(new Set(entryDays), start, end), goal: 7 },
  ].map((c) => ({ ...c, done: c.progress >= c.goal }));
}

const medals = (points) => MEDALS.map((m) => ({ ...m, earned: points >= m.at }));

module.exports = { today, addDays, weekStart, weekProgress, medals, POINTS };
