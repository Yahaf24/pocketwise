const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { buildAlerts } = require('./alerts');
const challenges = require('./challenges');

const DEFAULT_CATEGORIES = ['אוכל', 'תחבורה', 'לימודים', 'בילוי', 'דיור', 'אחר'];
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', 10);

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = (m) => new HttpError(400, m);

function isDate(s) {
  if (typeof s !== 'string' || !DATE_RE.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
const isInt = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
const MAX_CENTS = 2000000000;

function str(v, field, max = 100, required = true) {
  if (v == null || v === '') { if (required) throw bad(field + ' חסר'); return null; }
  if (typeof v !== 'string' || v.length > max) throw bad(field + ' לא תקין');
  return v.trim();
}
function id(v) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 2147483647) throw new HttpError(404, 'לא נמצא');
  return n;
}
function currentMonth() { return new Date().toISOString().slice(0, 7); }

function createApp({ query, jwtSecret }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10kb' }));
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Cache-Control', 'no-store');
    const origin = process.env.CORS_ORIGIN;
    if (origin) res.set('Access-Control-Allow-Origin', origin);
    res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.set('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
  const sign = (userId) => jwt.sign({ sub: userId }, jwtSecret, { algorithm: 'HS256', expiresIn: '7d' });

  app.get('/health', (req, res) => res.json({ ok: true }));

  // ---------- auth ----------
  function creds(body) {
    const email = str(body && body.email, 'מייל', 320).toLowerCase();
    const password = body && body.password;
    if (!EMAIL_RE.test(email)) throw bad('מייל לא תקין');
    if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72) throw bad('הסיסמה חייבת להכיל 8 עד 72 תווים');
    return { email, password };
  }
  app.post('/api/auth/register', h(async (req, res) => {
    const { email, password } = creds(req.body);
    const hash = await bcrypt.hash(password, 10);
    try {
      const r = await query(
        `WITH u AS (INSERT INTO users(email, password_hash) VALUES ($1, $2) RETURNING id),
              c AS (INSERT INTO categories(user_id, name) SELECT u.id, n FROM u, unnest($3::text[]) n)
         SELECT id FROM u`, [email, hash, DEFAULT_CATEGORIES]);
      res.status(201).json({ token: sign(r.rows[0].id) });
    } catch (e) {
      if (e.code === '23505') throw new HttpError(409, 'לא ניתן להירשם עם הפרטים האלה');
      throw e;
    }
  }));
  app.post('/api/auth/login', h(async (req, res) => {
    const { email, password } = creds(req.body);
    const r = await query('SELECT id, password_hash FROM users WHERE email = $1', [email]);
    const user = r.rows[0];
    const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !ok) throw new HttpError(401, 'מייל או סיסמה שגויים');
    res.json({ token: sign(user.id) });
  }));

  const auth = (req, res, next) => {
    const m = /^Bearer (.+)$/.exec(req.get('Authorization') || '');
    if (!m) return res.status(401).json({ error: 'נדרשת התחברות' });
    try {
      req.userId = jwt.verify(m[1], jwtSecret, { algorithms: ['HS256'] }).sub;
      next();
    } catch { res.status(401).json({ error: 'נדרשת התחברות' }); }
  };
  app.use('/api', (req, res, next) => (req.path.startsWith('/auth/') && req.path !== '/auth/me' ? next() : auth(req, res, next)));

  app.delete('/api/auth/me', h(async (req, res) => {
    await query('DELETE FROM users WHERE id = $1', [req.userId]);
    res.sendStatus(204);
  }));

  // ---------- categories ----------
  app.get('/api/categories', h(async (req, res) => {
    const r = await query('SELECT id, name FROM categories WHERE user_id = $1 ORDER BY id', [req.userId]);
    res.json(r.rows);
  }));

  // ---------- recurring (applied lazily once per month) ----------
  async function applyRecurring(userId) {
    const now = new Date();
    const month = now.toISOString().slice(0, 7);
    await query(
      `WITH due AS (
         UPDATE recurring_expenses SET last_applied_month = $2
         WHERE user_id = $1 AND active AND day_of_month <= $3 AND last_applied_month IS DISTINCT FROM $2
         RETURNING id, user_id, name, amount_cents, category_id, day_of_month)
       INSERT INTO transactions(user_id, type, amount_cents, category_id, occurred_on, note, recurring_id)
       SELECT user_id, 'expense', amount_cents, category_id, make_date($4, $5, day_of_month), name, id FROM due`,
      [userId, month, now.getUTCDate(), now.getUTCFullYear(), now.getUTCMonth() + 1]);
  }

  // ---------- transactions ----------
  function txBody(b) {
    if (!b || typeof b !== 'object') throw bad('גוף הבקשה חסר');
    if (!['expense', 'income'].includes(b.type)) throw bad('סוג לא תקין');
    if (!isInt(b.amount_cents, 1, MAX_CENTS)) throw bad('סכום לא תקין');
    if (!isDate(b.occurred_on)) throw bad('תאריך לא תקין');
    const cat = b.category_id == null ? null : (isInt(b.category_id, 1, 2147483647) ? b.category_id : (() => { throw bad('קטגוריה לא תקינה'); })());
    return [b.type, b.amount_cents, cat, b.occurred_on, str(b.note, 'הערה', 200, false)];
  }
  const fk = (e) => { if (e.code === '23503') throw bad('קטגוריה לא קיימת'); throw e; };

  app.get('/api/transactions', h(async (req, res) => {
    await applyRecurring(req.userId);
    const month = req.query.month;
    if (month !== undefined && !MONTH_RE.test(month)) throw bad('חודש לא תקין');
    const r = await query(
      `SELECT id, type, amount_cents, category_id, occurred_on::text AS occurred_on, note FROM transactions
       WHERE user_id = $1 AND ($2::text IS NULL OR to_char(occurred_on, 'YYYY-MM') = $2)
       ORDER BY occurred_on DESC, id DESC LIMIT 500`, [req.userId, month || null]);
    res.json(r.rows);
  }));
  app.post('/api/transactions', h(async (req, res) => {
    const v = txBody(req.body);
    try {
      const r = await query(
        `INSERT INTO transactions(user_id, type, amount_cents, category_id, occurred_on, note)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, type, amount_cents, category_id, occurred_on::text AS occurred_on, note`,
        [req.userId, ...v]);
      res.status(201).json(r.rows[0]);
    } catch (e) { fk(e); }
  }));
  app.put('/api/transactions/:id', h(async (req, res) => {
    const v = txBody(req.body);
    try {
      const r = await query(
        `UPDATE transactions SET type=$3, amount_cents=$4, category_id=$5, occurred_on=$6, note=$7
         WHERE id=$1 AND user_id=$2 RETURNING id, type, amount_cents, category_id, occurred_on::text AS occurred_on, note`,
        [id(req.params.id), req.userId, ...v]);
      if (!r.rows[0]) throw new HttpError(404, 'לא נמצא');
      res.json(r.rows[0]);
    } catch (e) { fk(e); }
  }));
  app.delete('/api/transactions/:id', h(async (req, res) => {
    const r = await query('DELETE FROM transactions WHERE id=$1 AND user_id=$2', [id(req.params.id), req.userId]);
    if (!r.rowCount) throw new HttpError(404, 'לא נמצא');
    res.sendStatus(204);
  }));

  // ---------- budgets ----------
  app.get('/api/budgets', h(async (req, res) => {
    const r = await query('SELECT category_id, limit_cents FROM budgets WHERE user_id=$1 ORDER BY category_id', [req.userId]);
    res.json(r.rows);
  }));
  app.put('/api/budgets/:categoryId', h(async (req, res) => {
    const limit = req.body && req.body.limit_cents;
    if (!isInt(limit, 0, MAX_CENTS)) throw bad('סכום לא תקין');
    try {
      const r = await query(
        `INSERT INTO budgets(user_id, category_id, limit_cents) VALUES ($1,$2,$3)
         ON CONFLICT (user_id, category_id) DO UPDATE SET limit_cents = EXCLUDED.limit_cents
         RETURNING category_id, limit_cents`, [req.userId, id(req.params.categoryId), limit]);
      res.json(r.rows[0]);
    } catch (e) { fk(e); }
  }));

  // ---------- recurring CRUD ----------
  function recBody(b) {
    if (!b || typeof b !== 'object') throw bad('גוף הבקשה חסר');
    if (!isInt(b.amount_cents, 1, MAX_CENTS)) throw bad('סכום לא תקין');
    if (!isInt(b.day_of_month, 1, 28)) throw bad('יום בחודש חייב להיות 1 עד 28');
    if (b.category_id != null && !isInt(b.category_id, 1, 2147483647)) throw bad('קטגוריה לא תקינה');
    return [str(b.name, 'שם', 60), b.amount_cents, b.category_id ?? null, b.day_of_month, b.active !== false];
  }
  const RCOLS = 'id, name, amount_cents, category_id, day_of_month, active';
  app.get('/api/recurring', h(async (req, res) => {
    const r = await query(`SELECT ${RCOLS} FROM recurring_expenses WHERE user_id=$1 ORDER BY day_of_month, id`, [req.userId]);
    res.json(r.rows);
  }));
  app.post('/api/recurring', h(async (req, res) => {
    const v = recBody(req.body);
    try {
      const r = await query(
        `INSERT INTO recurring_expenses(user_id, name, amount_cents, category_id, day_of_month, active)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING ${RCOLS}`, [req.userId, ...v]);
      res.status(201).json(r.rows[0]);
    } catch (e) { fk(e); }
  }));
  app.put('/api/recurring/:id', h(async (req, res) => {
    const v = recBody(req.body);
    try {
      const r = await query(
        `UPDATE recurring_expenses SET name=$3, amount_cents=$4, category_id=$5, day_of_month=$6, active=$7
         WHERE id=$1 AND user_id=$2 RETURNING ${RCOLS}`, [id(req.params.id), req.userId, ...v]);
      if (!r.rows[0]) throw new HttpError(404, 'לא נמצא');
      res.json(r.rows[0]);
    } catch (e) { fk(e); }
  }));
  app.delete('/api/recurring/:id', h(async (req, res) => {
    const r = await query('DELETE FROM recurring_expenses WHERE id=$1 AND user_id=$2', [id(req.params.id), req.userId]);
    if (!r.rowCount) throw new HttpError(404, 'לא נמצא');
    res.sendStatus(204);
  }));

  // ---------- goals ----------
  function goalBody(b) {
    if (!b || typeof b !== 'object') throw bad('גוף הבקשה חסר');
    if (!isInt(b.target_cents, 1, MAX_CENTS)) throw bad('סכום יעד לא תקין');
    const saved = b.saved_cents ?? 0;
    if (!isInt(saved, 0, MAX_CENTS)) throw bad('סכום שנחסך לא תקין');
    if (b.target_date != null && !isDate(b.target_date)) throw bad('תאריך לא תקין');
    return [str(b.name, 'שם', 60), b.target_cents, saved, b.target_date ?? null];
  }
  const GCOLS = 'id, name, target_cents, saved_cents, target_date::text AS target_date';
  app.get('/api/goals', h(async (req, res) => {
    const r = await query(`SELECT ${GCOLS} FROM goals WHERE user_id=$1 ORDER BY id`, [req.userId]);
    res.json(r.rows);
  }));
  app.post('/api/goals', h(async (req, res) => {
    const v = goalBody(req.body);
    const r = await query(`INSERT INTO goals(user_id, name, target_cents, saved_cents, target_date) VALUES ($1,$2,$3,$4,$5) RETURNING ${GCOLS}`, [req.userId, ...v]);
    res.status(201).json(r.rows[0]);
  }));
  app.put('/api/goals/:id', h(async (req, res) => {
    const v = goalBody(req.body);
    // One statement, so the balance and its log entry cannot drift apart. The row lock
    // makes concurrent updates each log their own difference.
    const r = await query(
      `WITH old AS (SELECT id, saved_cents FROM goals WHERE id=$1 AND user_id=$2 FOR UPDATE),
            upd AS (UPDATE goals g SET name=$3, target_cents=$4, saved_cents=$5, target_date=$6 FROM old WHERE g.id=old.id
                    RETURNING g.id, g.name, g.target_cents, g.saved_cents, g.target_date, g.saved_cents - old.saved_cents AS diff),
            dep AS (INSERT INTO savings_deposits(user_id, goal_id, amount_cents, month) SELECT $2, id, diff, $7 FROM upd WHERE diff <> 0)
       SELECT ${GCOLS} FROM upd`, [id(req.params.id), req.userId, ...v, currentMonth()]);
    if (!r.rows[0]) throw new HttpError(404, 'לא נמצא');
    res.json(r.rows[0]);
  }));
  app.delete('/api/goals/:id', h(async (req, res) => {
    const r = await query('DELETE FROM goals WHERE id=$1 AND user_id=$2', [id(req.params.id), req.userId]);
    if (!r.rowCount) throw new HttpError(404, 'לא נמצא');
    res.sendStatus(204);
  }));

  // ---------- insights ----------
  app.get('/api/insights', h(async (req, res) => {
    const month = req.query.month === undefined ? currentMonth() : req.query.month;
    if (!MONTH_RE.test(month)) throw bad('חודש לא תקין');
    if (month === currentMonth()) await applyRecurring(req.userId);
    const where = `user_id = $1 AND to_char(occurred_on, 'YYYY-MM') = $2`;
    const [tot, cat, dow, bud, sav] = await Promise.all([
      query(`SELECT type, COALESCE(SUM(amount_cents),0)::bigint AS total FROM transactions WHERE ${where} GROUP BY type`, [req.userId, month]),
      query(`SELECT category_id, SUM(amount_cents)::bigint AS total FROM transactions WHERE ${where} AND type='expense' GROUP BY category_id ORDER BY total DESC`, [req.userId, month]),
      query(`SELECT EXTRACT(DOW FROM occurred_on)::int AS dow, SUM(amount_cents)::bigint AS total FROM transactions WHERE ${where} AND type='expense' GROUP BY 1 ORDER BY 1`, [req.userId, month]),
      query('SELECT category_id, limit_cents FROM budgets WHERE user_id=$1', [req.userId]),
      query('SELECT COALESCE(SUM(amount_cents),0)::bigint AS total FROM savings_deposits WHERE user_id=$1 AND month=$2', [req.userId, month]),
    ]);
    const sum = (t) => Number((tot.rows.find((r) => r.type === t) || { total: 0 }).total);
    const income = sum('income');
    const expense = sum('expense');
    const byCategory = cat.rows.map((r) => ({ category_id: r.category_id, total_cents: Number(r.total) }));
    const limits = new Map(bud.rows.map((b) => [b.category_id, b.limit_cents]));
    const over = byCategory.filter((c) => limits.has(c.category_id) && c.total_cents > limits.get(c.category_id))
      .map((c) => ({ category_id: c.category_id, over_cents: c.total_cents - limits.get(c.category_id) }));
    const tips = over.map((o) => ({ type: 'over_budget', category_id: o.category_id, over_cents: o.over_cents }));
    if (income > 0 && expense > income) tips.push({ type: 'spending_exceeds_income', over_cents: expense - income });
    res.json({
      month, income_cents: income, expense_cents: expense, balance_cents: income - expense,
      by_category: byCategory,
      by_weekday: dow.rows.map((r) => ({ weekday: r.dow, total_cents: Number(r.total) })),
      over_budget: over, tips,
      saved_cents: Math.max(0, Number(sav.rows[0].total)),
    });
  }));

  // ---------- alerts ----------
  app.get('/api/alerts', h(async (req, res) => {
    await applyRecurring(req.userId);
    const now = new Date();
    const p = [req.userId];
    const [prefs, tot, rec, sav, last, cats] = await Promise.all([
      query(`SELECT ${SCOLS} FROM settings WHERE user_id=$1`, p),
      query(`SELECT type, SUM(amount_cents)::bigint AS total FROM transactions WHERE user_id=$1 AND to_char(occurred_on, 'YYYY-MM') = $2 GROUP BY type`, [req.userId, currentMonth()]),
      query('SELECT name, amount_cents, day_of_month, active FROM recurring_expenses WHERE user_id=$1', p),
      query(`SELECT COALESCE(SUM(amount_cents) FILTER (WHERE created_at > now() - interval '7 days'),0)::bigint AS week,
                    COALESCE(SUM(amount_cents) FILTER (WHERE created_at <= now() - interval '7 days' AND created_at > now() - interval '14 days'),0)::bigint AS prev
             FROM savings_deposits WHERE user_id=$1`, p),
      query('SELECT max(created_at) AS at FROM transactions WHERE user_id=$1 AND recurring_id IS NULL', p),
      // This month up to today against the same days of last month.
      query(`SELECT category_id,
                    COALESCE(SUM(amount_cents) FILTER (WHERE occurred_on >= date_trunc('month', $2::date)),0)::bigint AS current,
                    COALESCE(SUM(amount_cents) FILTER (WHERE occurred_on < date_trunc('month', $2::date) AND occurred_on <= ($2::date - interval '1 month')::date),0)::bigint AS previous
             FROM transactions WHERE user_id=$1 AND type='expense' AND category_id IS NOT NULL
               AND occurred_on >= date_trunc('month', $2::date) - interval '1 month' AND occurred_on <= $2::date
             GROUP BY category_id`, [req.userId, now.toISOString().slice(0, 10)]),
    ]);
    const sum = (t) => Number((tot.rows.find((r) => r.type === t) || { total: 0 }).total);
    const defaults = { notify_budget: true, notify_recurring: true, notify_savings: true, notify_spending: true, notify_inactive: true };
    res.json(buildAlerts({
      now,
      prefs: prefs.rows[0] || defaults,
      budget: prefs.rows[0] ? prefs.rows[0].monthly_budget_cents : null,
      income: sum('income'), expense: sum('expense'), recurring: rec.rows,
      savedWeek: Number(sav.rows[0].week), savedPrevWeek: Number(sav.rows[0].prev),
      lastEntry: last.rows[0].at,
      categories: cats.rows.map((c) => ({ category_id: c.category_id, current: Number(c.current), previous: Number(c.previous) })),
    }));
  }));

  // ---------- challenges ----------
  app.get('/api/challenges', h(async (req, res) => {
    const now = challenges.today();
    const start = challenges.weekStart(now);
    const prevStart = challenges.addDays(start, -7);
    const local = (col) => `((${col}) AT TIME ZONE 'Asia/Jerusalem')::date`;
    const [chk, dep, ent] = await Promise.all([
      query('SELECT day::text AS day FROM challenge_checkins WHERE user_id=$1 AND day >= $2', [req.userId, prevStart]),
      query(`SELECT ${local('created_at')}::text AS day, amount_cents AS amount FROM savings_deposits WHERE user_id=$1 AND ${local('created_at')} >= $2`, [req.userId, prevStart]),
      query(`SELECT DISTINCT ${local('created_at')}::text AS day FROM transactions WHERE user_id=$1 AND type='expense' AND recurring_id IS NULL AND ${local('created_at')} >= $2`, [req.userId, prevStart]),
    ]);
    const data = { checkins: chk.rows.map((r) => r.day), deposits: dep.rows, entryDays: ent.rows.map((r) => r.day) };
    const current = challenges.weekProgress(start, now, data);
    // Last week is checked too, so a challenge finished on Saturday night still counts.
    const finished = [
      ...current.filter((c) => c.done).map((c) => [c.id, start]),
      ...challenges.weekProgress(prevStart, challenges.addDays(start, -1), data).filter((c) => c.done).map((c) => [c.id, prevStart]),
    ];
    let fresh = [];
    if (finished.length) {
      const r = await query(
        `INSERT INTO challenge_awards(user_id, challenge, week) SELECT $1, c, w FROM unnest($2::text[], $3::date[]) AS t(c, w)
         ON CONFLICT DO NOTHING RETURNING challenge`, [req.userId, finished.map((f) => f[0]), finished.map((f) => f[1])]);
      fresh = r.rows.map((x) => x.challenge);
    }
    const count = await query('SELECT count(*)::int AS n FROM challenge_awards WHERE user_id=$1', [req.userId]);
    const points = count.rows[0].n * challenges.POINTS;
    res.json({ challenges: current, checked_today: data.checkins.includes(now), new: fresh, points, medals: challenges.medals(points) });
  }));
  // Only today can be marked or unmarked; past days cannot be filled in later.
  app.put('/api/challenges/checkin', h(async (req, res) => {
    const done = req.body && req.body.done;
    if (typeof done !== 'boolean') throw bad('הבקשה לא תקינה');
    await query(done ? 'INSERT INTO challenge_checkins(user_id, day) VALUES ($1,$2) ON CONFLICT DO NOTHING'
      : 'DELETE FROM challenge_checkins WHERE user_id=$1 AND day=$2', [req.userId, challenges.today()]);
    res.sendStatus(204);
  }));

  // ---------- settings ----------
  const SCOLS = 'theme, monthly_budget_cents, notify_budget, notify_daily, notify_recurring, monthly_savings_cents, notify_savings, notify_spending, notify_inactive';
  app.get('/api/settings', h(async (req, res) => {
    await query('INSERT INTO settings(user_id) VALUES ($1) ON CONFLICT DO NOTHING', [req.userId]);
    const r = await query(`SELECT ${SCOLS} FROM settings WHERE user_id=$1`, [req.userId]);
    res.json(r.rows[0]);
  }));
  app.put('/api/settings', h(async (req, res) => {
    const b = req.body;
    if (!b || typeof b !== 'object') throw bad('גוף הבקשה חסר');
    if (!['light', 'dark', 'system'].includes(b.theme)) throw bad('ערכת נושא לא תקינה');
    if (b.monthly_budget_cents != null && !isInt(b.monthly_budget_cents, 0, MAX_CENTS)) throw bad('תקציב לא תקין');
    const savings = b.monthly_savings_cents;
    if (savings != null && !isInt(savings, 0, MAX_CENTS)) throw bad('יעד חיסכון לא תקין');
    for (const k of ['notify_budget', 'notify_daily', 'notify_recurring']) if (typeof b[k] !== 'boolean') throw bad(k + ' לא תקין');
    const extra = ['notify_savings', 'notify_spending', 'notify_inactive'].map((k) => {
      if (b[k] !== undefined && typeof b[k] !== 'boolean') throw bad(k + ' לא תקין');
      return b[k] ?? null; // omitted keeps the stored value
    });
    const r = await query(
      `INSERT INTO settings(user_id, theme, monthly_budget_cents, notify_budget, notify_daily, notify_recurring, monthly_savings_cents, notify_savings, notify_spending, notify_inactive)
       VALUES ($1,$2,$3,$4,$5,$6,$7, COALESCE($9::boolean, true), COALESCE($10::boolean, true), COALESCE($11::boolean, true))
       ON CONFLICT (user_id) DO UPDATE SET theme=EXCLUDED.theme, monthly_budget_cents=EXCLUDED.monthly_budget_cents,
         notify_budget=EXCLUDED.notify_budget, notify_daily=EXCLUDED.notify_daily, notify_recurring=EXCLUDED.notify_recurring,
         monthly_savings_cents = CASE WHEN $8 THEN EXCLUDED.monthly_savings_cents ELSE settings.monthly_savings_cents END,
         notify_savings = COALESCE($9::boolean, settings.notify_savings),
         notify_spending = COALESCE($10::boolean, settings.notify_spending),
         notify_inactive = COALESCE($11::boolean, settings.notify_inactive)
       RETURNING ${SCOLS}`,
      [req.userId, b.theme, b.monthly_budget_cents ?? null, b.notify_budget, b.notify_daily, b.notify_recurring, savings ?? null, savings !== undefined, ...extra]);
    res.json(r.rows[0]);
  }));
  app.post('/api/push-token', h(async (req, res) => {
    const token = str(req.body && req.body.token, 'token', 200);
    await query('INSERT INTO push_tokens(user_id, token) VALUES ($1,$2) ON CONFLICT DO NOTHING', [req.userId, token]);
    res.sendStatus(204);
  }));

  app.use('/api', (req, res) => res.status(404).json({ error: 'לא נמצא' }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large') return res.status(400).json({ error: 'בקשה לא תקינה' });
    console.error(err.message);
    res.status(500).json({ error: 'שגיאת שרת' });
  });
  return app;
}

module.exports = { createApp, isDate };
