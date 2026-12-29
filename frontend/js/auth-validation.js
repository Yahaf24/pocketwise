// Checks for the account forms, and friendly Hebrew messages for the server's error codes.
// Pure functions (no DOM, no network) so they can be tested with `node --test tests/js`.
// Each check returns "" when the value is fine, or a short, supportive message in Hebrew.

import { t } from "./i18n.js";
export const PASSWORD_MIN_LENGTH = 8;
// Same pattern as USERNAME in backend/app/accounts.py.
const USERNAME_RE = /^[A-Za-z0-9_.\u05D0-\u05EA-]{3,30}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function checkUsername(value) {
  const v = String(value ?? "").trim();
  if (!v) return t("צריך לבחור שם משתמש.");
  if (v.length < 3 || v.length > 30) return t("שם המשתמש צריך להיות באורך 3 עד 30 תווים.");
  if (!USERNAME_RE.test(v)) return t("אפשר להשתמש באותיות, מספרים, נקודה, מקף וקו תחתון.");
  return "";
}

export function checkEmail(value) {
  const v = String(value ?? "").trim();
  if (!v) return t("צריך למלא כתובת אימייל.");
  if (v.length > 254 || !EMAIL_RE.test(v)) return t("כתובת האימייל לא נראית תקינה.");
  return "";
}

export function checkPassword(value) {
  const v = String(value ?? "");
  if (v.length < PASSWORD_MIN_LENGTH) return t("הסיסמה צריכה להיות לפחות {n} תווים.", { n: PASSWORD_MIN_LENGTH });
  if (v.length > 72) return t("הסיסמה ארוכה מדי (עד 72 תווים).");
  return "";
}

export function checkPasswordsMatch(a, b) {
  return a === b ? "" : t("הסיסמאות לא זהות.");
}

const MESSAGES = {
  invalid_credentials: t("האימייל או הסיסמה לא נכונים."),
  reset_unavailable: t("עדיין אי אפשר לאפס סיסמה באתר. בינתיים אפשר להמשיך להשתמש ב-PocketWise כאורח."),
  reset_invalid: t("הקישור לא תקף: הוא כבר שימש, או שעברו 30 דקות. אפשר לבקש קישור חדש."),
  wrong_password: t("הסיסמה לא נכונה."),
  username_taken: t("שם המשתמש כבר תפוס. נסו שם אחר."),
  email_taken: t("כבר יש חשבון עם האימייל הזה. אפשר להתחבר."),
  too_many_attempts: t("היו יותר מדי ניסיונות. נסו שוב בעוד 15 דקות."),
  no_goal: t("צריך קודם להגדיר יעד."),
  expenses_changed: t("ההוצאות השתנו בינתיים, ולכן לא שינינו כלום. רעננו את הדף ונסו שוב."),
  account_not_empty: t("בחשבון כבר יש נתונים, ולכן לא העתקנו כלום."),
  login_required: t("צריך להתחבר מחדש."),
  invalid_input: t("אחד הפרטים לא תקין. בדקו ונסו שוב."),
  network: t("אין חיבור כרגע. בדקו את האינטרנט ונסו שוב."),
  unavailable: t("השירות לא זמין כרגע. נסו שוב בעוד כמה דקות."),
};

/** Turn an error code from the server into a Hebrew message. */
export function friendlyAuthError(code) {
  return Object.hasOwn(MESSAGES, code ?? "") ? MESSAGES[code] : t("משהו לא הסתדר. נסו שוב.");
}
