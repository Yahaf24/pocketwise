// Tests for the account code. Run: node --test "tests/js/*.test.js"   (also run by pytest, tests/test_supabase_auth.py)
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkEmail, checkPassword, checkPasswordsMatch, checkUsername, friendlyAuthError } from "../../frontend/js/auth-validation.js";
import { createApi, createAuth, getSession } from "../../frontend/js/auth.js";
import { createAccountStore, createGuestStore, getStore, hasBudget } from "../../frontend/js/storage.js";

// ---------- fake server ----------
/** api(method, path, body) that records calls and answers from `replies`, e.g. { "POST login": [401, {...}] }. */
function fakeApi(replies = {}) {
  const calls = [];
  const api = async (method, path, body) => {
    calls.push([method, path, body]);
    const [status, data] = replies[`${method} ${path}`] ?? [200, { user: null }];
    return { status, data };
  };
  api.calls = calls;
  return api;
}
const USER = { username: "rahaf", email: "s@example.com", currency: "ILS" };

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

test("server error codes become Hebrew messages", () => {
  assert.equal(friendlyAuthError("invalid_credentials"), "האימייל או הסיסמה לא נכונים.");
  assert.match(friendlyAuthError("username_taken"), /תפוס/);
  assert.match(friendlyAuthError("too_many_attempts"), /יותר מדי/);
  for (const unknown of ["something_new", undefined, "toString"]) assert.equal(friendlyAuthError(unknown), "משהו לא הסתדר. נסו שוב.");
});

// ---------- talking to the server ----------
test("requests are JSON, stay on this site, and never put data in the address", async () => {
  let seen;
  const api = createApi(async (url, options) => { seen = { url, options }; return Response.json({ ok: true }); }, "https://site.test/api/");
  assert.deepEqual(await api("POST", "login", { email: "s@example.com" }), { status: 200, data: { ok: true } });
  assert.equal(seen.url, "https://site.test/api/login");
  assert.equal(seen.options.credentials, "same-origin");
  assert.equal(seen.options.headers["Content-Type"], "application/json");
  assert.equal(seen.options.body, '{"email":"s@example.com"}');
});

test("no internet gives a friendly message instead of a crash", async () => {
  const api = createApi(async () => { throw new TypeError("Failed to fetch"); }, "https://site.test/api/");
  const r = await createAuth(api).signIn({ email: "s@example.com", password: "x" });
  assert.match(r.message, /אין חיבור/);
});

test("a site without a server (GitHub Pages) stays in guest mode", async () => {
  const page404 = async () => new Response("<html>Not found</html>", { status: 404, headers: { "Content-Type": "text/html" } });
  assert.deepEqual(await getSession(createApi(page404, "https://site.test/api/")), { auth: null, user: null });
});

test("a server problem is reported, not treated as guest mode", async () => {
  const down = fakeApi({ "GET me": [503, { error: "unavailable" }] });
  await assert.rejects(getSession(down), /לא זמין/);
  await assert.rejects(createAuth(down).getUser(), /לא זמין/);
});

// ---------- auth flow ----------
test("sign-up sends trimmed details", async () => {
  const api = fakeApi({ "POST signup": [201, { user: USER }] });
  assert.deepEqual(await createAuth(api).signUp({ username: " rahaf ", email: " s@example.com ", password: " goodpass1" }), { ok: true });
  assert.deepEqual(api.calls, [["POST", "signup", { username: "rahaf", email: "s@example.com", password: " goodpass1" }]]);
});

test("sign-up with bad input never reaches the server", async () => {
  const api = fakeApi();
  assert.equal((await createAuth(api).signUp({ username: "ab", email: "s@example.com", password: "goodpass1" })).ok, false);
  assert.equal(api.calls.length, 0);
});

test("sign-up with a taken username shows a friendly message", async () => {
  const api = fakeApi({ "POST signup": [409, { error: "username_taken" }] });
  const r = await createAuth(api).signUp({ username: "taken", email: "s@example.com", password: "goodpass1" });
  assert.equal(r.ok, false);
  assert.match(r.message, /תפוס/);
});

test("login: success and wrong password", async () => {
  assert.deepEqual(await createAuth(fakeApi()).signIn({ email: "s@example.com", password: "x" }), { ok: true });
  const bad = fakeApi({ "POST login": [401, { error: "invalid_credentials" }] });
  assert.deepEqual(await createAuth(bad).signIn({ email: "s@example.com", password: "wrong" }),
    { ok: false, message: "האימייל או הסיסמה לא נכונים." });
});

test("current user, logout and deleting the account", async () => {
  const api = fakeApi({ "GET me": [200, { user: USER }] });
  const a = createAuth(api);
  assert.deepEqual(await a.getUser(), USER);
  assert.deepEqual(await a.signOut(), { ok: true });
  assert.equal((await a.deleteAccount("")).ok, false);
  assert.deepEqual(await a.deleteAccount("goodpass1"), { ok: true });
  assert.deepEqual(api.calls.slice(1), [["POST", "logout", undefined], ["DELETE", "me", { password: "goodpass1" }]]);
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

test("account mode uses the server, checks money first, and never sends a user id", async () => {
  const food = { name: "אוכל", amount: 80000, kind: "essential" };
  const api = fakeApi({
    "GET income": [200, { income: 430000 }],
    "GET expenses": [200, { expenses: [{ id: "e1", ...food }] }],
    "POST expenses": [201, { expense: { id: "e1", ...food } }],
    "GET goal": [200, { goal: null }],
  });
  const s = createAccountStore(api);
  assert.equal(s.mode, "account");
  await s.setIncome(430000);
  assert.equal(await s.getIncome(), 430000);
  assert.equal((await s.addExpense({ ...food, user_id: "someone-else" })).id, "e1");
  assert.equal((await s.listExpenses()).length, 1);
  await s.setGoal({ name: "מחשב", target: 600000, deadline: "2027-06-20", user_id: "someone-else" });
  assert.equal(await s.getGoal(), null);
  await s.removeExpense("e1");
  assert.deepEqual(api.calls.at(-1).slice(0, 2), ["DELETE", "expenses/e1"]);
  for (const [, , body] of api.calls) assert.ok(!body || !("user_id" in body), "no user id sent from the browser");
  const before = api.calls.length;
  await assert.rejects(s.setIncome(1.5), RangeError);
  assert.equal(api.calls.length, before);
});

test("an expired session is reported when saving", async () => {
  const s = createAccountStore(fakeApi({ "PUT income": [401, { error: "login_required" }] }));
  await assert.rejects(s.setIncome(100), /להתחבר מחדש/);
});

test("guest and account stores have the same methods", () => {
  const guestOnly = ["exportAll", "clear"], accountOnly = ["importBudget"];
  assert.deepEqual(Object.keys(createAccountStore(fakeApi())).filter((k) => !accountOnly.includes(k)),
    Object.keys(createGuestStore(memoryStorage())).filter((k) => !guestOnly.includes(k)));
});

test("getStore: guest when not logged in, account when logged in", async () => {
  globalThis.localStorage = memoryStorage();
  assert.equal(getStore({ auth: null, user: null }).mode, "guest");
  assert.equal(getStore(await getSession(fakeApi())).mode, "guest");
  const api = fakeApi({ "GET me": [200, { user: USER }] });
  const session = await getSession(api);
  assert.deepEqual(session.user, USER);
  assert.equal(getStore(session).mode, "account");
  assert.equal(api.calls.length, 1, "opening a page asks who is logged in only once, because each request takes time");
});

test("an expense can be edited, as a guest and in an account", async () => {
  const data = new Map();
  const guest = createGuestStore({ getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) });
  const rent = await guest.addExpense({ name: "Rent", amount: 220000, kind: "essential" });
  const coffee = await guest.addExpense({ name: "Coffee", amount: 5000, kind: "flexible" });
  await guest.updateExpense(rent.id, { name: "New rent", amount: 230000, kind: "essential" });
  assert.deepEqual(await guest.listExpenses(), [{ id: rent.id, name: "New rent", amount: 230000, kind: "essential", category: "other" }, coffee]);
  await assert.rejects(guest.updateExpense(rent.id, { name: "Rent", amount: 1.5, kind: "essential" }), RangeError);
  await assert.rejects(guest.updateExpense("missing", { name: "Rent", amount: 1, kind: "essential" }));

  const calls = [];
  const account = createAccountStore(async (...call) => { calls.push(call); return { status: 200, data: { expense: {} } }; });
  await account.updateExpense("e1", { name: " Tea ", amount: 700, kind: "flexible" });
  assert.deepEqual(calls, [["PUT", "expenses/e1", { name: "Tea", amount: 700, kind: "flexible", category: "other" }]]);
  const gone = createAccountStore(async () => ({ status: 404, data: { error: "not_found" } }));
  await assert.rejects(gone.updateExpense("e1", { name: "Tea", amount: 700, kind: "flexible" }), /ההוצאה כבר לא קיימת/);
});

test("changing the password checks the new one first", async () => {
  const api = fakeApi({ "POST password": [200, { user: USER }] });
  const auth = createAuth(api);
  assert.equal((await auth.changePassword({ password: "", newPassword: "goodpass2" })).ok, false);
  assert.equal((await auth.changePassword({ password: "goodpass1", newPassword: "short" })).ok, false);
  assert.equal(api.calls.length, 0);
  assert.deepEqual(await auth.changePassword({ password: "goodpass1", newPassword: "goodpass2" }), { ok: true });
  assert.deepEqual(api.calls, [["POST", "password", { password: "goodpass1", newPassword: "goodpass2" }]]);
});

test("a guest budget is copied to the account without ids, and stays in the browser", async () => {
  const guest = createGuestStore(memoryStorage());
  assert.equal(hasBudget(await guest.exportAll()), false);
  await guest.addExpense({ name: "Rent", amount: 220000, kind: "essential" });
  assert.equal(hasBudget(await guest.exportAll()), true);
  await guest.setGoal({ name: "Laptop", target: 600000, deadline: "2027-06-20" });
  const api = fakeApi({ "POST import": [201, { ok: true }] });
  await createAccountStore(api).importBudget(await guest.exportAll());
  assert.deepEqual(api.calls, [["POST", "import", { income: 0, expenses: [{ name: "Rent", amount: 220000, kind: "essential", category: "other" }],
    goal: { name: "Laptop", target: 600000, initialSaved: 0, deadline: "2027-06-20" }, contributions: [], plan: null, rejections: [], categoryBudgets: {}, gifts: [] }]]);
  assert.equal(hasBudget(await guest.exportAll()), true);
  const full = createAccountStore(fakeApi({ "POST import": [409, { error: "account_not_empty" }] }));
  await assert.rejects(full.importBudget(await guest.exportAll()), /כבר יש נתונים/);
});

test("savings are kept for guests and in accounts", async () => {
  const saving = { id: "11111111-1111-4111-8111-111111111111", amount: 20050, date: "2026-12-27" };
  const st = memoryStorage();
  // saved by an older version of the app, before savings existed
  st.setItem("pocketwise.guest.v1", JSON.stringify({ version: 1, income: 5, expenses: [], goal: null }));
  const guest = createGuestStore(st);
  assert.deepEqual(await guest.listContributions(), []);
  await assert.rejects(guest.addContribution(saving), /יעד/);
  await guest.setGoal({ name: "Laptop", target: 600000, deadline: "2027-06-20" });
  await guest.addContribution(saving);
  await guest.addContribution(saving); // double click
  assert.deepEqual(await guest.listContributions(), [saving]);
  await assert.rejects(guest.addContribution({ ...saving, id: "x", amount: 0 }), RangeError);
  await assert.rejects(guest.addContribution({ ...saving, id: "x", date: "soon" }), RangeError);

  const api = fakeApi({ "POST contributions": [201, { contribution: saving }], "GET contributions": [200, { contributions: [saving] }], "POST import": [201, { ok: true }] });
  const account = createAccountStore(api);
  await account.addContribution({ ...saving, user_id: "someone" });
  assert.deepEqual(await account.listContributions(), [saving]);
  await account.removeContribution(saving.id);
  await account.importBudget(await guest.exportAll());
  assert.deepEqual(api.calls[0], ["POST", "contributions", saving]);
  assert.deepEqual(api.calls[2].slice(0, 2), ["DELETE", `contributions/${saving.id}`]);
  assert.deepEqual(api.calls[3][2].contributions, [saving]);
  await guest.removeContribution(saving.id);
  assert.deepEqual(await guest.listContributions(), []);
});

test("a plan is confirmed all at once, for guests and in accounts", async () => {
  const guest = createGuestStore(memoryStorage());
  await guest.addExpense({ name: "Rent", amount: 180000, kind: "essential" });
  await guest.addExpense({ name: "Coffee", amount: 25000, kind: "flexible" });
  const [rent, coffee] = await guest.listExpenses();
  const plan = { monthly: 75000, start: "2026-12-27", target: 500000, deadline: "2027-08-27", changes: [{ id: coffee.id, from: 25000, to: 10000 }] };
  await assert.rejects(guest.confirmPlan(plan), /יעד/);
  await guest.setGoal({ name: "Laptop", target: 600000, initialSaved: 7, deadline: "2027-06-20" });
  await assert.rejects(guest.confirmPlan({ ...plan, changes: [...plan.changes, { id: rent.id, from: 180000, to: 1 }] }));
  await assert.rejects(guest.confirmPlan({ ...plan, monthly: 0 }), RangeError);
  assert.equal(await guest.getPlan(), null);
  assert.equal((await guest.listExpenses())[1].amount, 25000);
  await guest.confirmPlan(plan);
  assert.deepEqual(await guest.getPlan(), { monthly: 75000, start: "2026-12-27" });
  assert.deepEqual(await guest.getGoal(), { name: "Laptop", target: 500000, initialSaved: 7, deadline: "2027-08-27" });
  assert.deepEqual((await guest.listExpenses()).map((e) => e.amount), [180000, 10000]);
  await assert.rejects(guest.confirmPlan(plan), /ההוצאות השתנו/);
  await guest.rejectSuggestion({ type: "alt_a", fingerprint: "0123456789abcdef" });
  await guest.rejectSuggestion({ type: "alt_a", fingerprint: "fedcba9876543210" });
  assert.deepEqual(await guest.listRejections(), [{ type: "alt_a", fingerprint: "fedcba9876543210" }]);
  await guest.removePlan();
  assert.equal(await guest.getPlan(), null);

  const api = fakeApi({ "GET plan": [200, { plan: null }], "GET rejections": [200, { rejections: [] }] });
  const account = createAccountStore(api);
  await account.confirmPlan(plan);
  await account.rejectSuggestion({ type: "alt_b", fingerprint: "0123456789abcdef" });
  await account.removePlan();
  assert.equal(await account.getPlan(), null);
  assert.deepEqual(await account.listRejections(), []);
  assert.deepEqual(api.calls.slice(0, 3), [["PUT", "plan", plan], ["PUT", "rejections/alt_b", { fingerprint: "0123456789abcdef" }], ["DELETE", "plan", undefined]]);
});

test("a guest's own categories are copied to the account", async () => {
  const guest = createGuestStore(memoryStorage());
  const own = { id: "c-3f2b1c9e-8a4d-4b6e-9f10-2c5d7e8a9b01", name: "Coffee", colour: "#112233", icon: "restaurants", hidden: false };
  await guest.saveCategory(own);
  const api = fakeApi({ "POST import": [201, { ok: true }] });
  await createAccountStore(api).importBudget(await guest.exportAll());
  assert.deepEqual(api.calls[0][2].categories, [own]);
});
test("each month keeps what income and fixed expenses were, and only past months are copied", async () => {
  let today = new Date(2020, 0, 15);
  const guest = createGuestStore(memoryStorage(), () => today);
  assert.deepEqual(await guest.listHistory(), []);
  await guest.setIncome(400000);
  const rent = await guest.addExpense({ name: "Rent", amount: 220000, kind: "essential" });
  today = new Date(2020, 2, 3);
  await guest.removeExpense(rent.id);
  await guest.setIncome(500000);
  const spent = { name: "Rent", amount: 220000, kind: "essential", category: "other" };
  assert.deepEqual(await guest.listHistory(), [{ month: "2020-01", income: 400000, expenses: [spent] }, { month: "2020-03", income: 500000, expenses: [] }]);
  const api = fakeApi({ "POST import": [201, { ok: true }] });
  await createAccountStore(api).importBudget(await guest.exportAll());
  assert.deepEqual(api.calls[0][2].history.map((m) => m.month), ["2020-01", "2020-03"]);
});
test("correcting a past month changes that month and nothing else", async () => {
  let today = new Date(2020, 0, 15);
  const guest = createGuestStore(memoryStorage(), () => today);
  await guest.setIncome(400000);
  await guest.addExpense({ name: "Rent", amount: 220000, kind: "essential" });
  await guest.addGift({ id: "g1", name: "Shoes", amount: 100, date: "2020-01-10" });
  today = new Date(2020, 2, 3);
  await guest.addGift({ id: "g2", name: "Bag", amount: 200, date: "2020-03-01" });
  const before = await guest.exportAll();
  await guest.saveMonth({ month: "2020-01", income: 1, expenses: [], removed: ["g1", "g2"] });
  const after = await guest.exportAll();
  assert.deepEqual(after.history.map((m) => [m.month, m.income, m.expenses.length]), [["2020-01", 1, 0], ["2020-02", 400000, 1], ["2020-03", 400000, 1]]);
  assert.deepEqual([after.income, after.expenses, after.gifts.map((g) => g.id)], [before.income, before.expenses, ["g2"]]);
  await assert.rejects(guest.saveMonth({ month: "2020-03", income: 1, expenses: [] }), RangeError);
});