// Page logic for frontend/auth/*.html. Each page calls one init function.
// Messages are shown in #status (role="status", read out by screen readers); field errors under each field.

import { getAuth, isConfigured } from "./auth.js";
import { checkEmail, checkPassword, checkPasswordsMatch, checkUsername } from "./auth-validation.js";
import { getStore } from "./storage.js";

const $ = (id) => document.getElementById(id);

function say(text, kind = "ok") {
  const s = $("status");
  s.className = `status ${kind}`;
  s.textContent = text;
}

function fieldError(input, message) {
  const el = $(`${input.id}-error`);
  input.setAttribute("aria-invalid", message ? "true" : "false");
  if (el) el.textContent = message;
  return !message;
}

/** Check every field; focus the first bad one. */
function validate(checks) {
  let first = null;
  for (const [input, message] of checks) if (!fieldError(input, message) && !first) first = input;
  first?.focus();
  return !first;
}

async function busy(form, fn) {
  const btn = form.querySelector("button[type=submit]");
  btn.disabled = true;
  try { return await fn(); } finally { btn.disabled = false; }
}

/** When Supabase isn't set up yet: explain, keep guest mode, disable the form. Returns the auth or null. */
// `injected` lets tests pass a fake auth object; normal pages pass nothing.
async function authOrGuest(form, injected) {
  if (injected) return injected;
  if (isConfigured()) return getAuth();
  say("החשבונות עוד לא מחוברים באתר הזה. אפשר להמשיך להשתמש ב-PocketWise כאורח, והנתונים יישמרו בדפדפן הזה.", "error");
  form?.querySelectorAll("input, button").forEach((el) => { el.disabled = true; });
  return null;
}

export async function initSignup(injected) {
  const form = $("signup-form");
  const auth = await authOrGuest(form, injected);
  if (!auth) return;
  if (await auth.getUser()) { location.replace("account.html"); return; }
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const { username, email, password, password2 } = form.elements;
    if (!validate([[username, checkUsername(username.value)], [email, checkEmail(email.value)],
      [password, checkPassword(password.value)], [password2, checkPasswordsMatch(password.value, password2.value)]])) return;
    busy(form, async () => {
      const r = await auth.signUp({ username: username.value, email: email.value, password: password.value });
      if (!r.ok) return say(r.message, "error");
      form.reset();
      if (r.needsEmailConfirmation) say("כמעט סיימנו! שלחנו לכם מייל עם קישור לאישור החשבון. אחרי האישור אפשר להתחבר.");
      else location.replace("account.html");
    });
  });
}

export async function initLogin(injected) {
  const form = $("login-form");
  const auth = await authOrGuest(form, injected);
  if (!auth) return;
  if (await auth.getUser()) { location.replace("account.html"); return; }
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const { email, password } = form.elements;
    if (!validate([[email, checkEmail(email.value)], [password, password.value ? "" : "צריך למלא סיסמה."]])) return;
    busy(form, async () => {
      const r = await auth.signIn({ email: email.value, password: password.value });
      if (!r.ok) { password.value = ""; return say(r.message, "error"); }
      location.replace("account.html");
    });
  });
}

export async function initForgot(injected) {
  const form = $("forgot-form");
  const auth = await authOrGuest(form, injected);
  if (!auth) return;
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const { email } = form.elements;
    if (!validate([[email, checkEmail(email.value)]])) return;
    busy(form, async () => {
      const r = await auth.requestPasswordReset(email.value);
      if (!r.ok) return say(r.message, "error");
      say("אם יש חשבון עם הכתובת הזאת, שלחנו אליה קישור לאיפוס הסיסמה. הקישור תקף לזמן מוגבל.");
    });
  });
}

export async function initReset(injected) {
  const form = $("reset-form");
  const auth = await authOrGuest(form, injected);
  if (!auth) return;
  // The link from the email opens a short recovery session (supabase-js reads it from the URL).
  let ready = Boolean(await auth.getUser());
  auth.onChange((event, user) => { if (event === "PASSWORD_RECOVERY" || user) ready = true; });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const { password, password2 } = form.elements;
    if (!validate([[password, checkPassword(password.value)],
      [password2, checkPasswordsMatch(password.value, password2.value)]])) return;
    if (!ready) return say("הקישור לאיפוס לא תקף או שפג תוקפו. אפשר לבקש קישור חדש.", "error");
    busy(form, async () => {
      const r = await auth.updatePassword(password.value);
      if (!r.ok) return say(r.message, "error");
      form.reset();
      say("הסיסמה עודכנה. אתם מחוברים.");
      setTimeout(() => location.replace("account.html"), 1500);
    });
  });
}

export async function initAccount(injected) {
  const auth = await authOrGuest(null, injected);
  const user = auth && await auth.getUser();
  if (!user) {
    $("guest").hidden = false;
    return;
  }
  const { data: profile } = await auth.client.from("profiles").select("username").maybeSingle();
  $("username").textContent = profile?.username ?? user.user_metadata?.username ?? "";
  $("email").textContent = user.email ?? "";
  const store = await getStore(auth);
  const [income, expenses] = await Promise.all([store.getIncome(), store.listExpenses()]);
  $("summary").textContent = `הוצאות שמורות בחשבון: ${expenses.length}. ` + (income ? "ההכנסה החודשית שמורה." : "עוד לא הוזנה הכנסה חודשית.");
  $("member").hidden = false;
  $("logout").addEventListener("click", async () => {
    const r = await auth.signOut();
    if (!r.ok) return say(r.message, "error");
    location.replace("login.html");
  });
}
