// Tests for the account code. Run: node --test tests/js   (also run by pytest, tests/test_supabase_auth.py)
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkEmail, checkPassword, checkPasswordsMatch, checkUsername, friendlyAuthError } from "../../frontend/js/auth-validation.js";
import { authPageUrl, createAuth, isConfigured } from "../../frontend/js/auth.js";
import { createAccountStore, createGuestStore, getStore } from "../../frontend/js/storage.js";

// ---------- fake Supabase client ----------
function fakeClient({ session = null, errors = {} } = {}) {
  const calls = [];
  const rec = (name, result) => (...args) => { calls.push([name, ...args]); return Promise.resolve(result); };
  return {
    calls,
    auth: {
      signUp: rec("signUp", errors.signUp ? { data: {}, error: errors.signUp } : { data: { session: null, user: { id: "u1" } }, error: null }),
      signInWithPassword: rec("signIn", { data: {}, error: errors.signIn ?? null }),
      signOut: rec("signOut", { error: null }),
      resetPasswordForEmail: rec("reset", { data: {}, error: errors.reset ?? null }),
      updateUser: rec("updateUser", { data: {}, error: errors.updateUser ?? null }),
      getSession: rec("getSession", { data: { session } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
  };
}

// ---------- validation ----------
test("username rules", () => {
  assert.equal(checkUsername("rahaf_24"), "");
  assert.equal(checkUsername("רהף"), "");
  assert.notEqual(checkUsername(""), "");
  assert.notEqual(checkUsername("ab"), "");
  assert.notEqual(checkUsername("a".repeat(31)), "");
  assert.notEqual(checkUsername("has space"), "");
  assert.notEqual(checkUsername("<script>"), "");
});

test("email and password rules", () => {
  assert.equal(checkEmail("student@example.com"), "");
  assert.notEqual(checkEmail("student@"), "");
  assert.notEqual(checkEmail(""), "");
  assert.equal(checkPassword("12345678"), "");
  assert.notEqual(checkPassword("1234567"), "");
  assert.notEqual(checkPassword("x".repeat(73)), "");
  assert.equal(checkPasswordsMatch("abcdefgh", "abcdefgh"), "");
  assert.notEqual(checkPasswordsMatch("abcdefgh", "abcdefgX"), "");
});

test("auth errors become Hebrew messages that don't reveal whether an account exists", () => {
  const wrong = friendlyAuthError({ code: "invalid_credentials", message: "Invalid login credentials" });
  assert.equal(wrong, "האימייל או הסיסמה לא נכונים.");
  assert.match(friendlyAuthError({ status: 429, message: "too many" }), /יותר מדי/);
  assert.match(friendlyAuthError({ message: "Database error saving new user" }), /שם המשתמש/);
  assert.equal(friendlyAuthError(null), "");
  assert.equal(friendlyAuthError({ message: "something unexpected" }), "משהו לא הסתדר. נסו שוב.");
});

// ---------- auth flow ----------
test("Supabase is not configured in the repo, so the app stays in guest mode", () => {
  assert.equal(isConfigured(), false);
});

test("sign-up sends the username as metadata and returns to the login page", async () => {
  const c = fakeClient();
  const r = await createAuth(c).signUp({ username: " rahaf ", email: " s@example.com ", password: "goodpass1" });
  assert.deepEqual(r, { ok: true, needsEmailConfirmation: true });
  const [, args] = c.calls[0];
  assert.equal(args.email, "s@example.com");
  assert.deepEqual(args.options.data, { username: "rahaf" });
  assert.match(args.options.emailRedirectTo, /\/frontend\/auth\/login\.html$/);
});

test("sign-up with bad input never reaches Supabase", async () => {
  const c = fakeClient();
  const r = await createAuth(c).signUp({ username: "ab", email: "s@example.com", password: "goodpass1" });
  assert.equal(r.ok, false);
  assert.equal(c.calls.length, 0);
});

test("sign-up with a taken username shows a friendly message", async () => {
  const c = fakeClient({ errors: { signUp: { status: 500, message: "Database error saving new user" } } });
  const r = await createAuth(c).signUp({ username: "taken", email: "s@example.com", password: "goodpass1" });
  assert.equal(r.ok, false);
  assert.match(r.message, /תפוס/);
});

test("login: success and wrong password", async () => {
  assert.deepEqual(await createAuth(fakeClient()).signIn({ email: "s@example.com", password: "x" }), { ok: true });
  const bad = fakeClient({ errors: { signIn: { code: "invalid_credentials", message: "Invalid login credentials" } } });
  const r = await createAuth(bad).signIn({ email: "s@example.com", password: "wrong" });
  assert.equal(r.ok, false);
  assert.equal(r.message, "האימייל או הסיסמה לא נכונים.");
});

test("password reset reports success even when Supabase errors (no account enumeration)", async () => {
  const c = fakeClient({ errors: { reset: { status: 400, message: "User not found" } } });
  const r = await createAuth(c).requestPasswordReset("nobody@example.com");
  assert.deepEqual(r, { ok: true });
  assert.match(c.calls[0][2].redirectTo, /\/frontend\/auth\/reset-password\.html$/);
});

test("password reset: rate limit is shown, new password is checked", async () => {
  const limited = fakeClient({ errors: { reset: { status: 429, message: "rate limit" } } });
  assert.equal((await createAuth(limited).requestPasswordReset("s@example.com")).ok, false);
  const c = fakeClient();
  assert.equal((await createAuth(c).updatePassword("short")).ok, false);
  assert.deepEqual(await createAuth(c).updatePassword("newpass99"), { ok: true });
  assert.deepEqual(c.calls[0], ["updateUser", { password: "newpass99" }]);
});

test("logout and the current user", async () => {
  const c = fakeClient({ session: { user: { id: "u1", email: "s@example.com" } } });
  const a = createAuth(c);
  assert.equal((await a.getUser()).id, "u1");
  assert.deepEqual(await a.signOut(), { ok: true });
  assert.equal(await createAuth(fakeClient()).getUser(), null);
});

test("auth pages live next to each other in frontend/auth/", () => {
  assert.match(authPageUrl("login.html"), /\/frontend\/auth\/login\.html$/);
});

// ---------- storage ----------
function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

test("guest mode keeps income, expenses and goal in this browser", async () => {
  const s = createGuestStore(memoryStorage());
  assert.equal(s.mode, "guest");
  assert.equal(await s.getIncome(), 0);
  await s.setIncome(430000);
  const e = await s.addExpense({ name: "שכר דירה", amount: 220000, kind: "essential" });
  await s.addExpense({ name: "בילויים", amount: 20000, kind: "flexible" });
  await s.setGoal({ name: "מחשב", target: 600000, deadline: "2027-06-20" });
  assert.equal(await s.getIncome(), 430000);
  assert.equal((await s.listExpenses()).length, 2);
  await s.removeExpense(e.id);
  assert.deepEqual((await s.listExpenses()).map((x) => x.name), ["בילויים"]);
  assert.equal((await s.getGoal()).target, 600000);
});

test("money must be whole agorot: floats, negatives and huge values are rejected", async () => {
  const s = createGuestStore(memoryStorage());
  await assert.rejects(s.setIncome(4300.5), RangeError);
  await assert.rejects(s.setIncome(-1), RangeError);
  await assert.rejects(s.setIncome(1_000_000_001), RangeError);
  await assert.rejects(s.addExpense({ name: "x", amount: 100, kind: "other" }), RangeError);
  await assert.rejects(s.setGoal({ name: "x", target: 0, deadline: "2027-01-01" }), RangeError);
});

test("broken guest data in the browser doesn't crash the app", async () => {
  const st = memoryStorage();
  st.setItem("pocketwise.guest.v1", "{not json");
  assert.equal(await createGuestStore(st).getIncome(), 0);
});

function fakeDb() {
  const calls = [];
  const chain = (table) => {
    const q = { table, ops: [] };
    calls.push(q);
    const has = (op) => q.ops.some((o) => o[0] === op);
    // Every query method records itself and returns the same object; awaiting it gives a result.
    const api = new Proxy({}, {
      get: (_, op) => op === "then"
        ? (resolve) => resolve({ data: has("single") ? { id: "e1" } : has("maybeSingle") ? null : [], error: null })
        : (...args) => { q.ops.push([op, ...args]); return api; },
    });
    return api;
  };
  return { calls, from: chain };
}

test("account mode writes to the user's tables and never sends a user_id (the database sets it, RLS checks it)", async () => {
  const db = fakeDb();
  const s = createAccountStore(db);
  assert.equal(s.mode, "account");
  await s.setIncome(430000);
  const e = await s.addExpense({ name: "אוכל", amount: 80000, kind: "essential" });
  assert.equal(e.id, "e1");
  await s.setGoal({ name: "מחשב", target: 600000, deadline: "2027-06-20" });
  const written = db.calls.flatMap((q) => q.ops.filter((o) => o[0] === "upsert" || o[0] === "insert").map((o) => o[1]));
  assert.equal(written.length, 3);
  for (const row of written) assert.ok(!("user_id" in row), "no user_id sent from the browser");
  assert.deepEqual(db.calls.map((q) => q.table), ["budgets", "expenses", "goals"]);
  await assert.rejects(s.setIncome(1.5), RangeError);
});

test("getStore: guest when not logged in, account when logged in", async () => {
  globalThis.localStorage = memoryStorage();
  assert.equal((await getStore(null)).mode, "guest");
  assert.equal((await getStore(createAuth(fakeClient()))).mode, "guest");
  const loggedIn = createAuth(fakeClient({ session: { user: { id: "u1" } } }));
  assert.equal((await getStore(loggedIn)).mode, "account");
});
