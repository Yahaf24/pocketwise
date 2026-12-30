// Page logic for frontend/auth/*.html. Each page calls one init function.
// Messages are shown in #status (role="status", read out by screen readers); field errors under each field.

import { t } from "./i18n.js";
import { getSession } from "./auth.js";
import { checkEmail, checkPassword, checkPasswordsMatch, checkUsername, friendlyAuthError } from "./auth-validation.js";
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

/** The auth object, or null with an explanation on the page and the form switched off. */
// `injected` lets tests pass a fake auth object; normal pages pass nothing.
async function authOrGuest(form, injected) {
  let reason = t("באתר הזה אין חשבונות. אפשר להמשיך להשתמש ב-PocketWise כאורח, והנתונים יישמרו בדפדפן הזה.");
  try {
    const session = injected ? { auth: injected, user: await injected.getUser() } : await getSession();
    if (session.auth) return session;
  } catch (e) {
    reason = e.message;
  }
  say(reason, "error");
  form?.querySelectorAll("input, button").forEach((el) => { el.disabled = true; });
  return null;
}

export async function initSignup(injected) {
  const form = $("signup-form");
  const session = await authOrGuest(form, injected);
  if (!session) return;
  if (session.user) { location.replace("../index.html"); return; }
  const { auth } = session;
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const { username, email, password, password2 } = form.elements;
    if (!validate([[username, checkUsername(username.value)], [email, checkEmail(email.value)],
      [password, checkPassword(password.value)], [password2, checkPasswordsMatch(password.value, password2.value)]])) return;
    busy(form, async () => {
      const r = await auth.signUp({ username: username.value, email: email.value, password: password.value });
      if (!r.ok) return say(r.message, "error");
      location.replace("../index.html");
    });
  });
}

export async function initLogin(injected) {
  const form = $("login-form");
  const session = await authOrGuest(form, injected);
  if (!session) return;
  if (session.user) { location.replace("../index.html"); return; }
  const { auth } = session;
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const { email, password } = form.elements;
    if (!validate([[email, checkEmail(email.value)], [password, password.value ? "" : t("צריך למלא סיסמה.")]])) return;
    busy(form, async () => {
      const r = await auth.signIn({ email: email.value, password: password.value });
      if (!r.ok) { password.value = ""; return say(r.message, "error"); }
      location.replace("../index.html");
    });
  });
}

export async function initForgot(injected) {
  const form = $("forgot-form");
  const session = await authOrGuest(form, injected);
  if (!session) { form.hidden = true; return; }
  const { auth } = session;
  if (!await auth.canResetPassword()) {
    form.hidden = true;
    say(friendlyAuthError("reset_unavailable"), "error");
    return;
  }
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const { email } = form.elements;
    if (!validate([[email, checkEmail(email.value)]])) return;
    busy(form, async () => {
      const r = await auth.requestPasswordReset(email.value);
      if (!r.ok) return say(r.message, "error");
      form.hidden = true;
      say(t("אם יש חשבון עם הכתובת הזו, שלחנו אליה קישור לאיפוס. הוא פועל 30 דקות. כדאי לבדוק גם בתיקיית הספאם."));
    });
  });
}

/** The token arrives after "#" in the emailed link. It is taken out of the address bar right away. */
export async function initReset(injected, address = globalThis.location, history = globalThis.history) {
  const form = $("reset-form");
  const token = new URLSearchParams(address.hash.slice(1)).get("token");
  if (token) history.replaceState(null, "", address.pathname);
  const session = await authOrGuest(form, injected);
  if (!session) return;
  const { auth } = session;
  if (!token) {
    form.hidden = true;
    say(friendlyAuthError("reset_invalid"), "error");
    return;
  }
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const { newPassword, newPassword2 } = form.elements;
    if (!validate([[newPassword, checkPassword(newPassword.value)],
      [newPassword2, checkPasswordsMatch(newPassword.value, newPassword2.value)]])) return;
    busy(form, async () => {
      const r = await auth.resetPassword({ token, newPassword: newPassword.value });
      if (!r.ok) return say(r.message, "error");
      form.hidden = true;
      say(t("הסיסמה עודכנה. אפשר להתחבר עם הסיסמה החדשה."));
    });
  });
}

export async function initAccount(injected) {
  const session = await authOrGuest(null, injected);
  if (!session) return;
  const { auth, user } = session;
  if (!user) {
    $("guest").hidden = false;
    return;
  }
  $("username").textContent = user.username;
  $("email").textContent = user.email;
  $("member").hidden = false;
  $("logout").addEventListener("click", async () => {
    const r = await auth.signOut();
    if (!r.ok) return say(r.message, "error");
    location.replace("login.html");
  });
  const passwordForm = $("password-form");
  passwordForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const { current, newPassword, newPassword2 } = passwordForm.elements;
    if (!validate([[current, current.value ? "" : t("צריך למלא סיסמה.")], [newPassword, checkPassword(newPassword.value)],
      [newPassword2, checkPasswordsMatch(newPassword.value, newPassword2.value)]])) return;
    busy(passwordForm, async () => {
      const r = await auth.changePassword({ password: current.value, newPassword: newPassword.value });
      if (!r.ok) { current.value = ""; return say(r.message, "error"); }
      passwordForm.reset();
      say(t("הסיסמה עודכנה. מכשירים אחרים התנתקו."));
    });
  });
  const form = $("delete-form");
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const { password } = form.elements;
    if (!validate([[password, password.value ? "" : t("צריך למלא סיסמה.")]])) return;
    busy(form, async () => {
      const r = await auth.deleteAccount(password.value);
      password.value = "";
      if (!r.ok) return say(r.message, "error");
      $("member").hidden = true;
      $("guest").hidden = false;
      say(t("החשבון נמחק, יחד עם כל הנתונים שנשמרו בו."));
    });
  });
  try {
    const store = getStore(session);
    const [income, expenses] = await Promise.all([store.getIncome(), store.listExpenses()]);
    $("summary").textContent = t("הוצאות שמורות בחשבון: {n}. ", { n: expenses.length }) + (income ? t("ההכנסה החודשית שמורה.") : t("עוד לא הוזנה הכנסה חודשית."));
  } catch (e) {
    say(e.message, "error");
  }
}
