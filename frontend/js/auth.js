// PocketWise accounts (D12) through Supabase Auth.
// Supabase stores and checks passwords (hashed on their side); this code never stores or logs a password.
// Sessions persist in this browser (supabase-js keeps them in localStorage and refreshes the token),
// so a user stays logged in until they log out.
//
// createAuth(client) holds the logic and takes any object with the supabase-js `auth` API, so tests can
// pass a fake client. getAuth() builds the real client from supabase-config.js, or returns null when the
// project isn't configured yet (guest mode only).

import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./supabase-config.js";
import { checkEmail, checkPassword, checkUsername, friendlyAuthError } from "./auth-validation.js";

const SUPABASE_JS = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm";

export function isConfigured() {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

/** Address of a page in frontend/auth/, so email links come back to this site (local or GitHub Pages). */
export function authPageUrl(page) {
  return new URL(`../auth/${page}`, import.meta.url).href; // this file is frontend/js/auth.js
}

const fail = (message) => ({ ok: false, message });

export function createAuth(client, { pageUrl = authPageUrl } = {}) {
  const auth = client.auth;
  return {
    client,

    async signUp({ username, email, password }) {
      const bad = checkUsername(username) || checkEmail(email) || checkPassword(password);
      if (bad) return fail(bad);
      const { data, error } = await auth.signUp({
        email: email.trim(),
        password,
        options: { data: { username: username.trim() }, emailRedirectTo: pageUrl("login.html") },
      });
      if (error) return fail(friendlyAuthError(error));
      // With email confirmation on (Supabase default) there is no session until the user clicks the link.
      return { ok: true, needsEmailConfirmation: !data.session };
    },

    async signIn({ email, password }) {
      const bad = checkEmail(email) || (password ? "" : "צריך למלא סיסמה.");
      if (bad) return fail(bad);
      const { error } = await auth.signInWithPassword({ email: email.trim(), password });
      return error ? fail(friendlyAuthError(error)) : { ok: true };
    },

    async signOut() {
      const { error } = await auth.signOut();
      return error ? fail(friendlyAuthError(error)) : { ok: true };
    },

    /** Always reports success for a valid email, so the page never reveals whether an account exists. */
    async requestPasswordReset(email) {
      const bad = checkEmail(email);
      if (bad) return fail(bad);
      const { error } = await auth.resetPasswordForEmail(email.trim(), { redirectTo: pageUrl("reset-password.html") });
      if (error && (error.status === 429 || String(error.code).includes("rate_limit"))) return fail(friendlyAuthError(error));
      return { ok: true };
    },

    /** Set a new password. Works only inside the session opened by the reset link. */
    async updatePassword(password) {
      const bad = checkPassword(password);
      if (bad) return fail(bad);
      const { error } = await auth.updateUser({ password });
      return error ? fail(friendlyAuthError(error)) : { ok: true };
    },

    async getUser() {
      const { data } = await auth.getSession();
      return data?.session?.user ?? null;
    },

    onChange(callback) {
      const { data } = auth.onAuthStateChange((event, session) => callback(event, session?.user ?? null));
      return () => data?.subscription?.unsubscribe();
    },
  };
}

let cached;
/** The app's auth object, or null when Supabase isn't configured (guest mode only). */
export async function getAuth() {
  if (!isConfigured()) return null;
  if (!cached) {
    cached = import(SUPABASE_JS).then(({ createClient }) =>
      createAuth(createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      })));
  }
  return cached;
}
