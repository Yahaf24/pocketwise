// Where the user's budget is saved.
//   Guest mode (no account): in this browser only, localStorage key "pocketwise.guest.v1" (V1 behaviour, kept).
//   Account mode (logged in): in Supabase, tables budgets / expenses / goals. Row Level Security makes sure
//   each user reads and writes only their own rows; this code never sends a user_id, the database fills it in.
// Both stores have the same methods, and every amount is integer agorot (CLAUDE.md rule 2).

const GUEST_KEY = "pocketwise.guest.v1";
const MAX_AGOROT = 1_000_000_000; // ₪10,000,000 (D2)
const KINDS = ["essential", "flexible"];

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
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(deadline))) throw new RangeError("deadline must be YYYY-MM-DD");
  return { name: n, target, initialSaved, deadline };
}

// ---------- guest mode ----------
export function createGuestStore(storage = globalThis.localStorage) {
  const empty = () => ({ version: 1, income: 0, expenses: [], goal: null });
  const read = () => {
    try {
      const data = JSON.parse(storage.getItem(GUEST_KEY));
      return data?.version === 1 ? data : empty();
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
    async removeExpense(id) { const d = read(); d.expenses = d.expenses.filter((e) => e.id !== id); write(d); },
    async getGoal() { return read().goal; },
    async setGoal(goal) { const d = read(); d.goal = checkGoal(goal); write(d); },
    /** Everything saved in this browser, e.g. to offer copying it into a new account. */
    async exportAll() { return read(); },
    async clear() { storage.removeItem(GUEST_KEY); },
  };
}

// ---------- account mode ----------
function must({ data, error }) {
  if (error) throw new Error(error.message || "database error");
  return data;
}

export function createAccountStore(client) {
  const db = (table) => client.from(table);
  return {
    mode: "account",
    async getIncome() {
      const row = must(await db("budgets").select("monthly_income_agorot").maybeSingle());
      return row?.monthly_income_agorot ?? 0;
    },
    async setIncome(agorot) {
      checkAgorot(agorot);
      must(await db("budgets").upsert({ monthly_income_agorot: agorot, updated_at: new Date().toISOString() }));
    },
    async listExpenses() {
      const rows = must(await db("expenses").select("id, name, amount_agorot, kind").order("created_at"));
      return rows.map((r) => ({ id: r.id, name: r.name, amount: r.amount_agorot, kind: r.kind }));
    },
    async addExpense(expense) {
      const e = checkExpense(expense);
      const r = must(await db("expenses").insert({ name: e.name, amount_agorot: e.amount, kind: e.kind })
        .select("id").single());
      return { id: r.id, ...e };
    },
    async removeExpense(id) { must(await db("expenses").delete().eq("id", id)); },
    async getGoal() {
      const r = must(await db("goals").select("name, target_agorot, initial_saved_agorot, deadline").maybeSingle());
      return r && { name: r.name, target: r.target_agorot, initialSaved: r.initial_saved_agorot, deadline: r.deadline };
    },
    async setGoal(goal) {
      const g = checkGoal(goal);
      must(await db("goals").upsert({ name: g.name, target_agorot: g.target, initial_saved_agorot: g.initialSaved,
        deadline: g.deadline, updated_at: new Date().toISOString() }));
    },
  };
}

/** The store for the current visitor: their account if logged in, otherwise this browser (guest mode). */
export async function getStore(auth) {
  const user = auth ? await auth.getUser() : null;
  return user ? createAccountStore(auth.client) : createGuestStore();
}
