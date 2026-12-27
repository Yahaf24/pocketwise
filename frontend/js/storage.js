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
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const EXPENSE_GONE = t("ההוצאה כבר לא קיימת. רעננו את הדף.");

function checkAgorot(value, { min = 0 } = {}) {
  if (!Number.isSafeInteger(value) || value < min || value > MAX_AGOROT)
    throw new RangeError("amount must be whole agorot between 0 and 1,000,000,000");
}
function checkExpense({ name, amount, kind }) {
  const n = String(name ?? "").trim();
  if (!n || n.length > 60) throw new RangeError("expense name must be 1–60 characters");
  checkAgorot(amount);
  if (!KINDS.includes(kind)) throw new RangeError("kind must be essential or flexible");
  return { name: n, amount, kind };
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
  if (!DATE.test(String(date))) throw new RangeError("date must be YYYY-MM-DD");
  return { id, amount, date };
}

/** Is anything saved in this budget? */
export const hasBudget = ({ income, expenses, goal }) => Boolean(income || expenses.length || goal);

// ---------- guest mode ----------
export function createGuestStore(storage = globalThis.localStorage) {
  const empty = () => ({ version: 1, income: 0, expenses: [], goal: null, contributions: [] });
  const read = () => {
    try {
      const data = JSON.parse(storage.getItem(GUEST_KEY));
      return data?.version === 1 ? { ...empty(), ...data } : empty(); // older data has no contributions
    } catch {
      return empty();
    }
  };
  const write = (data) => storage.setItem(GUEST_KEY, JSON.stringify(data));
  return {
    mode: "guest",
    async getIncome() { return read().income; },
    async setIncome(agorot) { checkAgorot(agorot); const d = read(); d.income = agorot; write(d); },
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
    async removeExpense(id) { const d = read(); d.expenses = d.expenses.filter((e) => e.id !== id); write(d); },
    async getGoal() { return read().goal; },
    async setGoal(goal) { const d = read(); d.goal = checkGoal(goal); write(d); },
    async listContributions() { return read().contributions; },
    async addContribution(contribution) {
      const d = read();
      if (!d.goal) throw new Error(friendlyAuthError("no_goal"));
      d.contributions = addContribution(d.contributions, checkContribution(contribution)); write(d);
    },
    async removeContribution(id) { const d = read(); d.contributions = d.contributions.filter((c) => c.id !== id); write(d); },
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
    async setIncome(agorot) { checkAgorot(agorot); await send("PUT", "income", { income: agorot }); },
    async listExpenses() { return (await send("GET", "expenses")).expenses; },
    async addExpense(expense) { return (await send("POST", "expenses", checkExpense(expense))).expense; },
    async updateExpense(id, expense) {
      return (await send("PUT", `expenses/${encodeURIComponent(id)}`, checkExpense(expense))).expense;
    },
    async removeExpense(id) { await send("DELETE", `expenses/${encodeURIComponent(id)}`); },
    async getGoal() { return (await send("GET", "goal")).goal; },
    async setGoal(goal) { await send("PUT", "goal", checkGoal(goal)); },
    async listContributions() { return (await send("GET", "contributions")).contributions; },
    async addContribution(contribution) { await send("POST", "contributions", checkContribution(contribution)); },
    async removeContribution(id) { await send("DELETE", `contributions/${encodeURIComponent(id)}`); },
    /** Copy a guest's exportAll() into this account. The server refuses if the account already has data. */
    async importBudget({ income, expenses, goal, contributions }) {
      checkAgorot(income);
      await send("POST", "import", { income, expenses: expenses.map(checkExpense), goal: goal && checkGoal(goal),
        contributions: contributions.map(checkContribution) });
    },
  };
}

/** The store for the current visitor: their account if logged in, otherwise this browser (guest mode). */
export async function getStore(auth) {
  const user = auth ? await auth.getUser() : null;
  return user ? createAccountStore(auth.api) : createGuestStore();
}
