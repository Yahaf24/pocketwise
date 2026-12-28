// Checks for the account forms, and friendly Hebrew messages for the server's error codes.
// Pure functions (no DOM, no network) so they can be tested with `node --test tests/js`.
// Each check returns "" when the value is fine, or a short, supportive message in Hebrew.

export const PASSWORD_MIN_LENGTH = 8;
// Same pattern as USERNAME in backend/app/accounts.py.
const USERNAME_RE = /^[A-Za-z0-9_.\u05D0-\u05EA-]{3,30}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function checkUsername(value) {
  const v = String(value ?? "").trim();
  if (!v) return "צריך לבחור שם משתמש.";
  if (v.length < 3 || v.length > 30) return "שם המשתמש צריך להיות באורך 3 עד 30 תווים.";
  if (!USERNAME_RE.test(v)) return "אפשר להשתמש באותיות, מספרים, נקודה, מקף וקו תחתון.";
  return "";
}

export function checkEmail(value) {
  const v = String(value ?? "").trim();
  if (!v) return "צריך למלא כתובת אימייל.";
  if (v.length > 254 || !EMAIL_RE.test(v)) return "כתובת האימייל לא נראית תקינה.";
  return "";
}

export function checkPassword(value) {
  const v = String(value ?? "");
  if (v.length < PASSWORD_MIN_LENGTH) return `הסיסמה צריכה להיות לפחות ${PASSWORD_MIN_LENGTH} תווים.`;
  if (v.length > 72) return "הסיסמה ארוכה מדי (עד 72 תווים).";
  return "";
}

export function checkPasswordsMatch(a, b) {
  return a === b ? "" : "הסיסמאות לא זהות.";
}

const MESSAGES = {
  invalid_credentials: "האימייל או הסיסמה לא נכונים.",
  wrong_password: "הסיסמה לא נכונה.",
  username_taken: "שם המשתמש כבר תפוס. נסו שם אחר.",
  email_taken: "כבר יש חשבון עם האימייל הזה. אפשר להתחבר.",
  too_many_attempts: "היו יותר מדי ניסיונות. נסו שוב בעוד 15 דקות.",
  no_goal: "צריך קודם להגדיר יעד.",
  expenses_changed: "ההוצאות השתנו בינתיים, ולכן לא שינינו כלום. רעננו את הדף ונסו שוב.",
  account_not_empty: "בחשבון כבר יש נתונים, ולכן לא העתקנו כלום.",
  login_required: "צריך להתחבר מחדש.",
  invalid_input: "אחד הפרטים לא תקין. בדקו ונסו שוב.",
  network: "אין חיבור כרגע. בדקו את האינטרנט ונסו שוב.",
  unavailable: "השירות לא זמין כרגע. נסו שוב בעוד כמה דקות.",
};

/** Turn an error code from the server into a Hebrew message. */
export function friendlyAuthError(code) {
  return Object.hasOwn(MESSAGES, code ?? "") ? MESSAGES[code] : "משהו לא הסתדר. נסו שוב.";
}
