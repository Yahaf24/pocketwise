// Checks for the account forms, and friendly Hebrew messages for Supabase Auth errors.
// Pure functions (no DOM, no network) so they can be tested with `node --test tests/js`.
// Each check returns "" when the value is fine, or a short, supportive message in Hebrew.

export const PASSWORD_MIN_LENGTH = 8;
// Same pattern as the profiles.username check in supabase/migrations.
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

/** Turn a Supabase Auth error into a Hebrew message. Never says whether an email is registered. */
export function friendlyAuthError(error) {
  if (!error) return "";
  const code = String(error.code ?? "");
  const msg = String(error.message ?? "").toLowerCase();
  if (code === "invalid_credentials" || msg.includes("invalid login credentials"))
    return "האימייל או הסיסמה לא נכונים.";
  if (code === "email_not_confirmed" || msg.includes("email not confirmed"))
    return "צריך לאשר את כתובת האימייל. בדקו את תיבת הדואר שלכם.";
  if (code === "weak_password" || msg.includes("password should"))
    return `הסיסמה חלשה מדי. נסו סיסמה של לפחות ${PASSWORD_MIN_LENGTH} תווים.`;
  if (code === "over_request_rate_limit" || code === "over_email_send_rate_limit" || error.status === 429)
    return "היו יותר מדי ניסיונות. נסו שוב בעוד כמה דקות.";
  if (msg.includes("database error saving new user"))
    return "שם המשתמש כבר תפוס. נסו שם אחר.";
  if (code === "same_password") return "הסיסמה החדשה צריכה להיות שונה מהקודמת.";
  if (msg.includes("failed to fetch") || msg.includes("network"))
    return "אין חיבור כרגע. בדקו את האינטרנט ונסו שוב.";
  return "משהו לא הסתדר. נסו שוב.";
}
