// Where the user's budget is saved.
//   Guest mode (no account): in this browser only, localStorage key "pocketwise.guest.v1" (V1 behaviour, kept).
//   Account mode (logged in): on our server (backend/app/budget.py), which takes the user from the session
//   cookie. This code never sends a user id.
// Both stores have the same methods, and every amount is integer agorot (CLAUDE.md rule 2).

import { t } from "./i18n.js";
import { friendlyAuthError } from "./auth-validation.js";
import { addContribution } from "./engine.js";

const GUEST_KEY = "pocketwise.guest.v1";
const MAX_AGOROT = 1_000_000_000; // ₪10,000,000 (D2)
const KINDS = ["essential", "flexible"];
const CATEGORIES = ["food", "restaurants", "rent", "utilities", "home", "transport", "tuition", "supplies", "health", "sport",
  "clothes", "jewelry", "cosmetics", "perfume", "care", "salon", "fun", "events", "travel", "subscriptions",
  "electronics", "presents", "donations", "pets", "unexpected", "other"];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const EXPENSE_GONE = t("ההוצאה כבר לא קיימת. רעננו את הדף.");

function checkAgorot(value, { min = 0 } = {}) {
  if (!Number.isSafeInteger(value) || value < min || value > MAX_AGOROT)
    throw new RangeError("amount must be whole agorot between 0 and 1,000,000,000");
}
const CUSTOM_CATEGORY = /^c-[0-9a-f-]{36}$/; // a user's own category
function checkCategory(category) {
  if (!CATEGORIES.includes(category) && !CUSTOM_CATEGORY.test(category)) throw new RangeError("unknown expense category");
  return category;
}
function checkCategorySetting({ id, name = null, colour, icon, hidden = false }) {
  checkCategory(id);
  const n = name === null ? null : String(name).trim();
  if ((n === null && !CATEGORIES.includes(id)) || (n !== null && (!n || n.length > 30))) throw new RangeError("category name must be 1–30 characters");
  if (!/^#[0-9A-Fa-f]{6}$/.test(colour)) throw new RangeError("colour must be #rrggbb");
  if (!CATEGORIES.includes(icon)) throw new RangeError("unknown icon");
  if (typeof hidden !== "boolean" || (hidden && id === "other")) throw new RangeError("this category cannot be hidden");
  return { id, name: n, colour, icon, hidden };
}
function checkExpense({ name, amount, kind, category = "other", dueDay = null }) {
  const n = String(name ?? "").trim();
  if (!n || n.length > 60) throw new RangeError("expense name must be 1–60 characters");
  checkAgorot(amount);
  if (!KINDS.includes(kind)) throw new RangeError("kind must be essential or flexible");
  // The day of the month it is paid, for the reminder (D30). Optional.
  if (dueDay !== null && !(Number.isInteger(dueDay) && dueDay >= 1 && dueDay <= 31)) throw new RangeError("day must be 1–31");
  return { name: n, amount, kind, category: checkCategory(category), ...(dueDay !== null && { dueDay }) };
}
function checkGoal({ name, target, initialSaved = 0, deadline }) {
  const n = String(name ?? "").trim();
  if (!n || n.length > 60) throw new RangeError("goal name must be 1–60 characters");
  checkAgorot(target, { min: 1 });
  checkAgorot(initialSaved);
  if (!DATE.test(String(deadline))) throw new RangeError("deadline must be YYYY-MM-DD");
  return { name: n, target, initialSaved, deadline };
}

function checkContribution({ id, amount, date }) {
  checkAgorot(amount, { min: 1 });
  checkDate(date);
  return { id, amount, date };
}

/** A one-time expense with its date (D20, D21). A present sends no category or kind. */
function checkGift({ id, name, amount, date, category = "presents", kind = "flexible" }) {
  const n = String(name ?? "").trim();
  if (!n || n.length > 60) throw new RangeError("gift name must be 1–60 characters");
  if (!KINDS.includes(kind)) throw new RangeError("kind must be essential or flexible");
  return { name: n, ...checkContribution({ id, amount, date }), category: checkCategory(category), kind };
}
/** "YYYY-MM" of a date, in the user's own time. */
export const monthKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
const checkDate = (value) => { if (!DATE.test(String(value))) throw new RangeError("date must be YYYY-MM-DD"); };
function checkPlan({ monthly, start }) {
  checkAgorot(monthly, { min: 1 });
  checkDate(start);
  return { monthly, start };
}
/** A plan the user confirmed, with the goal amount, deadline and expense changes that come with it. */
function checkConfirmation({ target, deadline, changes = [], ...plan }) {
  checkAgorot(target, { min: 1 });
  checkDate(deadline);
  for (const { from, to } of changes) { checkAgorot(from); checkAgorot(to); if (to > from) throw new RangeError("a plan can only reduce an expense"); }
  return { ...checkPlan(plan), target, deadline, changes: changes.map(({ id, from, to }) => ({ id, from, to })) };
}

/** A corrected past month (D22): its income, its fixed expenses, and changes to its own one-time expenses. */
function checkMonth({ month, income, expenses, oneTime = [], removed = [] }) {
  if (!/^\d{4}-\d{2}$/.test(String(month))) throw new RangeError("month must be YYYY-MM");
  checkAgorot(income);
  return { month, income, expenses: expenses.map(checkExpense), oneTime: oneTime.map(checkGift), removed };
}

function checkStyle({ colour, icon }) {
  if (!/^#[0-9A-Fa-f]{6}$/.test(colour)) throw new RangeError("colour must be #rrggbb");
  if (!CATEGORIES.includes(icon)) throw new RangeError("unknown icon");
  return { colour, icon };
}
/** One of the other goals (D23). */
function checkExtraGoal({ id, priority = 0, archived = false, ...goal }) {
  if (!Number.isInteger(priority) || priority < 0 || priority > 1000 || typeof archived !== "boolean") throw new RangeError("bad goal");
  return { id, ...checkGoal(goal), ...checkStyle(goal), priority, archived };
}

/** A wish (D24): something to buy one day. It is not an expense. */
function checkWish({ id, name, price, category = "other", priority = 2, notify = true, image = null }) {
  const n = String(name ?? "").trim();
  if (!n || n.length > 60) throw new RangeError("name must be 1–60 characters");
  if (![1, 2, 3].includes(priority) || typeof notify !== "boolean") throw new RangeError("bad wish");
  if (image !== null && !(image.length <= 24000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image)))
    throw new RangeError("bad picture");
  checkAgorot(price, { min: 1 });
  checkCategory(category);
  return { id, name: n, price, category, priority, notify, image };
}

/** A saving challenge (D26). It only describes a goal the user set for themselves. */
function checkChallenge({ id, type, period, name = null, target, start, completedOn = null, checkins = [] }) {
  if (!["save", "flex", "count", "streak", "check"].includes(type) || !["week", "month"].includes(period)) throw new RangeError("bad challenge");
  const n = name === null ? null : String(name).trim();
  if (n !== null && (!n || n.length > 60)) throw new RangeError("name must be 1–60 characters");
  checkAgorot(target, { min: 1 });
  checkDate(start);
  if (completedOn !== null) checkDate(completedOn);
  checkins.forEach(checkDate);
  return { id, type, period, name: n, target, start, completedOn, checkins: [...new Set(checkins)].sort() };
}

export const INCOME_CATEGORIES = ["salary", "scholarship", "family", "other"];
/** The id of the source made from a total that was saved before there were sources. */
const OLD_INCOME = "00000000-0000-4000-8000-000000000000";

/** One source of income (D28). An empty name is shown as "monthly income". */
function checkIncome({ id, name = null, category, amount, kind, date = null }) {
  const n = String(name ?? "").trim();
  if (n.length > 60) throw new RangeError("income name must be up to 60 characters");
  if (!INCOME_CATEGORIES.includes(category)) throw new RangeError("unknown income category");
  if (kind !== "fixed" && kind !== "once") throw new RangeError("kind must be fixed or once");
  checkAgorot(amount, { min: 1 });
  if (kind === "once") checkDate(date);
  return { id, name: n || null, category, amount, kind, date: kind === "once" ? date : null };
}

const fixedTotal = (incomes) => incomes.filter((i) => i.kind === "fixed").reduce((sum, i) => sum + i.amount, 0);

/** The one-time incomes of this month: they count in this month only. */
export const earnedInMonth = (incomes = [], today) =>
  incomes.filter((i) => i.kind === "once" && i.date.startsWith(today.slice(0, 7))).reduce((sum, i) => sum + i.amount, 0);

/** Is anything saved in this budget? */
export const hasBudget = ({ income, incomes, expenses, goal, gifts, extraGoals, wishlist }) =>
  Boolean(income || incomes?.length || expenses.length || goal || gifts?.length || extraGoals?.length || wishlist?.length);

// ---------- guest mode ----------
export function createGuestStore(storage = globalThis.localStorage, now = () => new Date()) {
  const empty = () => ({ version: 1, income: 0, incomes: [], expenses: [], goal: null, contributions: [], plan: null, rejections: [], categoryBudgets: {}, gifts: [], categories: [], history: [], extraGoals: [], goalStyle: null, wishlist: [], challenges: [] });
  const read = () => {
    try {
      const data = JSON.parse(storage.getItem(GUEST_KEY));
      if (data?.version !== 1) return empty();
      const all = { ...empty(), ...data }; // older data has no savings or plan
      // A total saved before there were sources is one fixed source.
      if (!all.incomes.length && all.income) all.incomes = [{ id: OLD_INCOME, name: null, category: "other", amount: all.income, kind: "fixed", date: null }];
      return all;
    } catch {
      return empty();
    }
  };
  // This month's income and monthly expenses as they are now (D22). Earlier months are never touched.
  const record = (data) => {
    if (!data.income && !data.expenses.length && !data.history.length) return data;
    const month = monthKey(now());
    const entry = { month, income: data.income,
      expenses: data.expenses.map(({ name, amount, kind, category = "other" }) => ({ name, amount, kind, category })) };
    return { ...data, history: [...data.history.filter((m) => m.month !== month), entry] };
  };
  const write = (data) => storage.setItem(GUEST_KEY, JSON.stringify(record(data)));
  return {
    mode: "guest",
    async getIncome() { return read().income; },
    async listHistory() {
      const data = record(read()); // so data entered before this existed is kept from now on
      if (data.history.length) write(data);
      return data.history;
    },
    async setIncome(agorot) {
      checkAgorot(agorot);
      const d = read();
      d.incomes = d.incomes.filter((i) => i.kind !== "fixed");
      if (agorot) d.incomes.push({ id: OLD_INCOME, name: null, category: "other", amount: agorot, kind: "fixed", date: null });
      d.income = agorot; write(d);
    },
    async listIncomes() { return read().incomes; },
    async saveIncome(income) {
      const checked = checkIncome(income), d = read();
      d.incomes = d.incomes.some((i) => i.id === checked.id) ? d.incomes.map((i) => (i.id === checked.id ? checked : i)) : [...d.incomes, checked];
      d.income = fixedTotal(d.incomes);
      checkAgorot(d.income);
      write(d);
    },
    async removeIncome(id) {
      const d = read();
      d.incomes = d.incomes.filter((i) => i.id !== id); d.income = fixedTotal(d.incomes); write(d);
    },
    async listExpenses() { return read().expenses; },
    async addExpense(expense) {
      const e = { id: crypto.randomUUID(), ...checkExpense(expense) };
      const d = read(); d.expenses.push(e); write(d);
      return e;
    },
    async updateExpense(id, expense) {
      const checked = checkExpense(expense);
      const d = read(), i = d.expenses.findIndex((e) => e.id === id);
      if (i < 0) throw new Error(EXPENSE_GONE);
      d.expenses[i] = { id, ...checked }; write(d);
      return d.expenses[i];
    },
    async saveMonth(correction) {
      const { month, income, expenses, oneTime, removed } = checkMonth(correction);
      const d = record(read()), records = [...d.history].sort((a, b) => a.month.localeCompare(b.month));
      if (!records.length || month < records[0].month || month >= monthKey(now())) throw new RangeError("not a past month");
      // A later month without its own record shows the one before it: give it one first, so it stays as it was.
      const [year, number] = month.split("-").map(Number), next = monthKey(new Date(year, number, 1));
      if (!records.some((m) => m.month === next)) records.push({ ...records.findLast((m) => m.month <= month), month: next });
      d.history = [...records.filter((m) => m.month !== month), { month, income, expenses }]
        .sort((a, b) => a.month.localeCompare(b.month));
      const inMonth = (g) => g.date.startsWith(month);
      d.gifts = d.gifts.filter((g) => !(inMonth(g) && removed.includes(g.id)))
        .map((g) => (inMonth(g) ? { ...g, ...oneTime.find((e) => e.id === g.id), date: g.date } : g));
      write(d);
    },
    async removeExpense(id) {
      const d = record(read()); // a first record must still include the expense being removed
      d.expenses = d.expenses.filter((e) => e.id !== id); write(d);
    },
    async listCategories() { return read().categories; },
    async saveCategory(setting) {
      const checked = checkCategorySetting(setting), d = read();
      d.categories = [...d.categories.filter((c) => c.id !== checked.id), checked];
      write(d);
    },
    async listGifts() { return read().gifts.map((g) => ({ category: "presents", kind: "flexible", ...g })); },
    async addGift(gift) {
      const checked = checkGift(gift), d = read();
      if (!d.gifts.some((g) => g.id === checked.id)) d.gifts.push(checked);
      write(d);
    },
    async removeGift(id) { const d = read(); d.gifts = d.gifts.filter((g) => g.id !== id); write(d); },
    async getCategoryBudgets() { return read().categoryBudgets; },
    async setCategoryBudget(category, agorot) {
      checkCategory(category); checkAgorot(agorot);
      const d = read();
      if (agorot) d.categoryBudgets[category] = agorot; else delete d.categoryBudgets[category];
      write(d);
    },
    async getGoal() { return read().goal; },
    async setGoal(goal) { const d = read(); d.goal = checkGoal(goal); write(d); },
    async listChallenges() { return read().challenges; },
    async saveChallenge(challenge) {
      const checked = checkChallenge(challenge), d = read(), before = d.challenges.find((c) => c.id === checked.id);
      d.challenges = before ? d.challenges.map((c) => (c.id === checked.id ? checked : c)) : [...d.challenges, checked];
      write(d);
    },
    async removeChallenge(id) { const d = read(); d.challenges = d.challenges.filter((c) => c.id !== id); write(d); },
    async listWishes() { return read().wishlist; },
    async saveWish(wish) {
      const checked = checkWish(wish), d = read();
      d.wishlist = d.wishlist.some((w) => w.id === checked.id) ? d.wishlist.map((w) => (w.id === checked.id ? checked : w)) : [...d.wishlist, checked];
      write(d);
    },
    async removeWish(id) { const d = read(); d.wishlist = d.wishlist.filter((w) => w.id !== id); write(d); },
    async listGoals() { const d = read(); return { main: d.goalStyle, goals: d.extraGoals }; },
    async saveGoal(goal) {
      const checked = checkExtraGoal(goal), d = read(), before = d.extraGoals.find((g) => g.id === checked.id);
      const saved = { ...checked, contributions: before?.contributions ?? [] };
      d.extraGoals = before ? d.extraGoals.map((g) => (g.id === saved.id ? saved : g)) : [...d.extraGoals, saved];
      write(d);
    },
    async addGoalSaving(goalId, contribution) {
      const d = read(), goal = d.extraGoals.find((g) => g.id === goalId);
      if (!goal) throw new Error(friendlyAuthError("not_found"));
      goal.contributions = addContribution(goal.contributions, checkContribution(contribution)); write(d);
    },
    async removeGoalSaving(goalId, id) {
      const d = read(), goal = d.extraGoals.find((g) => g.id === goalId);
      if (goal) goal.contributions = goal.contributions.filter((c) => c.id !== id);
      write(d);
    },
    async saveGoalStyle(style) { const d = read(); d.goalStyle = { priority: 0, ...d.goalStyle, ...checkStyle(style) }; write(d); },
    async orderGoals(order) {
      const d = read();
      if (order.includes("main")) d.goalStyle = { colour: "#4F46E5", icon: "other", ...d.goalStyle, priority: order.indexOf("main") };
      d.extraGoals = d.extraGoals.map((g) => (order.includes(g.id) ? { ...g, priority: order.indexOf(g.id) } : g));
      write(d);
    },
    /** The main goal becomes an archived one, with its savings. Its plan and rejections end. */
    async archiveMainGoal(id) {
      const d = read();
      if (!d.goal) throw new Error(friendlyAuthError("no_goal"));
      const style = { colour: "#4F46E5", icon: "other", priority: 0, ...d.goalStyle };
      d.extraGoals.push({ id, ...d.goal, ...style, archived: true, contributions: d.contributions });
      write({ ...d, goal: null, goalStyle: null, contributions: [], plan: null, rejections: [] });
    },
    async listContributions() { return read().contributions; },
    async addContribution(contribution) {
      const d = read();
      if (!d.goal) throw new Error(friendlyAuthError("no_goal"));
      d.contributions = addContribution(d.contributions, checkContribution(contribution)); write(d);
    },
    async removeContribution(id) { const d = read(); d.contributions = d.contributions.filter((c) => c.id !== id); write(d); },
    async getPlan() { return read().plan; },
    async confirmPlan(confirmation) {
      const { target, deadline, changes, ...plan } = checkConfirmation(confirmation);
      const d = read();
      if (!d.goal) throw new Error(friendlyAuthError("no_goal"));
      for (const { id, from, to } of changes) {
        const expense = d.expenses.find((e) => e.id === id && e.kind === "flexible" && e.amount === from); // rule 3
        if (!expense) throw new Error(friendlyAuthError("expenses_changed"));
        expense.amount = to;
      }
      write({ ...d, goal: { ...d.goal, target, deadline }, plan }); // only now, so it is everything or nothing
    },
    async removePlan() { write({ ...read(), plan: null }); },
    async listRejections() { return read().rejections; },
    async rejectSuggestion({ type, fingerprint }) {
      const d = read(); d.rejections = [...d.rejections.filter((r) => r.type !== type), { type, fingerprint }]; write(d);
    },
    /** Everything saved in this browser, e.g. to offer copying it into a new account. */
    async exportAll() { return read(); },
    async clear() { storage.removeItem(GUEST_KEY); },
  };
}

// ---------- account mode ----------
export function createAccountStore(api) {
  const send = async (method, path, body) => {
    const { status, data } = await api(method, path, body);
    if (status === 404 && path.startsWith("expenses/")) throw new Error(EXPENSE_GONE);
    if (status < 200 || status >= 300 || !data) throw new Error(friendlyAuthError(data?.error));
    return data;
  };
  return {
    mode: "account",
    async getIncome() { return (await send("GET", "income")).income; },
    async listHistory() { return (await send("GET", "history")).history; },
    async setIncome(agorot) { checkAgorot(agorot); await send("PUT", "income", { income: agorot }); },
    async listIncomes() { return (await send("GET", "incomes")).incomes; },
    async saveIncome(income) {
      const { id, ...body } = checkIncome(income);
      await send("PUT", `incomes/${encodeURIComponent(id)}`, body);
    },
    async removeIncome(id) { await send("DELETE", `incomes/${encodeURIComponent(id)}`); },
    async listExpenses() { return (await send("GET", "expenses")).expenses; },
    async addExpense(expense) { return (await send("POST", "expenses", checkExpense(expense))).expense; },
    async updateExpense(id, expense) {
      return (await send("PUT", `expenses/${encodeURIComponent(id)}`, checkExpense(expense))).expense;
    },
    async saveMonth(correction) {
      const { month, ...body } = checkMonth(correction);
      await send("PUT", `history/${month}`, body);
    },
    async removeExpense(id) { await send("DELETE", `expenses/${encodeURIComponent(id)}`); },
    async listCategories() { return (await send("GET", "categories")).categories; },
    async saveCategory(setting) {
      const { id, ...body } = checkCategorySetting(setting);
      await send("PUT", `categories/${encodeURIComponent(id)}`, body);
    },
    async listGifts() { return (await send("GET", "gifts")).gifts; },
    async addGift(gift) { await send("POST", "gifts", checkGift(gift)); },
    async removeGift(id) { await send("DELETE", `gifts/${encodeURIComponent(id)}`); },
    async getCategoryBudgets() { return (await send("GET", "category-budgets")).budgets; },
    async setCategoryBudget(category, agorot) {
      checkAgorot(agorot);
      await send("PUT", `category-budgets/${checkCategory(category)}`, { amount: agorot });
    },
    async getGoal() { return (await send("GET", "goal")).goal; },
    async setGoal(goal) { await send("PUT", "goal", checkGoal(goal)); },
    async listChallenges() { return (await send("GET", "challenges")).challenges; },
    async saveChallenge(challenge) {
      const { id, ...body } = checkChallenge(challenge);
      await send("PUT", `challenges/${encodeURIComponent(id)}`, body);
    },
    async removeChallenge(id) { await send("DELETE", `challenges/${encodeURIComponent(id)}`); },
    async listWishes() { return (await send("GET", "wishlist")).wishlist; },
    async saveWish(wish) {
      const { id, ...body } = checkWish(wish);
      await send("PUT", `wishlist/${encodeURIComponent(id)}`, body);
    },
    async removeWish(id) { await send("DELETE", `wishlist/${encodeURIComponent(id)}`); },
    async listGoals() { return send("GET", "goals"); },
    async saveGoal(goal) {
      const { id, ...body } = checkExtraGoal(goal);
      await send("PUT", `goals/${encodeURIComponent(id)}`, body);
    },
    async addGoalSaving(goalId, contribution) { await send("POST", `goals/${encodeURIComponent(goalId)}/savings`, checkContribution(contribution)); },
    async removeGoalSaving(goalId, id) { await send("DELETE", `goals/${encodeURIComponent(goalId)}/savings/${encodeURIComponent(id)}`); },
    async saveGoalStyle(style) { await send("PUT", "goal-style", checkStyle(style)); },
    async orderGoals(order) { await send("PUT", "goal-order", { order }); },
    async archiveMainGoal(id) { await send("POST", "goal-archive", { id }); },
    async listContributions() { return (await send("GET", "contributions")).contributions; },
    async addContribution(contribution) { await send("POST", "contributions", checkContribution(contribution)); },
    async removeContribution(id) { await send("DELETE", `contributions/${encodeURIComponent(id)}`); },
    async getPlan() { return (await send("GET", "plan")).plan; },
    async confirmPlan(confirmation) { await send("PUT", "plan", checkConfirmation(confirmation)); },
    async removePlan() { await send("DELETE", "plan"); },
    async listRejections() { return (await send("GET", "rejections")).rejections; },
    async rejectSuggestion({ type, fingerprint }) { await send("PUT", `rejections/${type}`, { fingerprint }); },
    /** Copy a guest's exportAll() into this account. The server refuses if the account already has data. */
    async importBudget({ income, incomes = [], expenses, goal, contributions, plan, rejections, categoryBudgets = {}, gifts = [], categories = [], history = [], extraGoals = [], goalStyle = null, wishlist = [], challenges = [] }) {
      checkAgorot(income);
      // Only months that are over: the server records this month from the data itself.
      const past = history.filter((m) => m.month < monthKey()).map((m) => ({ month: m.month, income: m.income, expenses: m.expenses.map(checkExpense) }));
      await send("POST", "import", { income, ...(incomes.length && { incomes: incomes.map(checkIncome) }), expenses: expenses.map(checkExpense), goal: goal && checkGoal(goal),
        contributions: contributions.map(checkContribution), plan: plan && checkPlan(plan), rejections, categoryBudgets, gifts: gifts.map(checkGift), ...(categories.length && { categories: categories.map(checkCategorySetting) }), ...(past.length && { history: past }),
        ...(extraGoals.length && { extraGoals: extraGoals.map((g) => ({ ...checkExtraGoal(g), contributions: g.contributions.map(checkContribution) })) }),
        ...(goalStyle && { goalStyle: { ...checkStyle(goalStyle), priority: goalStyle.priority ?? 0 } }),
        ...(challenges.length && { challenges: challenges.map(checkChallenge) }),
        ...(wishlist.length && { wishlist: wishlist.map((w) => ({ ...checkWish(w), image: null })) }) });
      // Pictures follow one by one: together they would be too big for one request.
      for (const wish of wishlist.filter((w) => w.image)) await this.saveWish(wish);
    },
  };
}

/** The store for the current visitor: their account if logged in, otherwise this browser (guest mode). */
export function getStore({ auth, user }) {
  return user ? createAccountStore(auth.api) : createGuestStore();
}
