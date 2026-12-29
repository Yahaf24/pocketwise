// PocketWise accounts through our own server (backend/app/, docs/NEON-SERVER-PLAN.md).
// The server stores passwords only as hashes. The session is an HttpOnly cookie that JavaScript can't read,
// so a user stays logged in on this browser until they log out (up to 30 days).
//
// createApi(fetch) talks to the server; createAuth(api) holds the logic, so tests can pass a fake api.
// getSession() gives auth: null when the site has no accounts server (for example on GitHub Pages): guest mode only.

import { lang, t } from "./i18n.js";
import { checkEmail, checkPassword, checkUsername, friendlyAuthError } from "./auth-validation.js";

const API_URL = new URL("../api/", import.meta.url).href; // this file is served as /js/auth.js

/** request(method, path, body) -> { status, data }. `data` is null when the reply isn't JSON. */
export function createApi(fetchFn = globalThis.fetch, base = API_URL) {
  return async function request(method, path, body) {
    const options = { method, credentials: "same-origin", cache: "no-store" };
    if (method !== "GET") {
      options.headers = { "Content-Type": "application/json" };
      options.body = JSON.stringify(body ?? {});
    }
    let response;
    try {
      response = await fetchFn(new URL(path, base).href, options);
    } catch {
      return { status: 0, data: { error: "network" } };
    }
    const isJson = (response.headers.get("Content-Type") ?? "").includes("application/json");
    return { status: response.status, data: isJson ? await response.json() : null };
  };
}

const fail = (message) => ({ ok: false, message });

export function createAuth(api) {
  const send = async (method, path, body) => {
    const { status, data } = await api(method, path, body);
    return status >= 200 && status < 300 && data ? { ok: true } : fail(friendlyAuthError(data?.error));
  };
  return {
    api,

    async signUp({ username, email, password }) {
      const bad = checkUsername(username) || checkEmail(email) || checkPassword(password);
      return bad ? fail(bad) : send("POST", "signup", { username: username.trim(), email: email.trim(), password });
    },

    async signIn({ email, password }) {
      const bad = checkEmail(email) || (password ? "" : t("צריך למלא סיסמה."));
      return bad ? fail(bad) : send("POST", "login", { email: email.trim(), password });
    },

    signOut: () => send("POST", "logout"),

    /** Can this site email a reset link? False also when it can't be asked. */
    async canResetPassword() {
      const { status, data } = await api("GET", "password-reset");
      return status === 200 && data?.available === true;
    },

    /** Success says nothing about whether the account exists. */
    async requestPasswordReset(email) {
      const bad = checkEmail(email);
      return bad ? fail(bad) : send("POST", "password-reset", { email: email.trim(), lang });
    },

    async resetPassword({ token, newPassword }) {
      const bad = checkPassword(newPassword);
      return bad ? fail(bad) : send("POST", "password-reset/confirm", { token, newPassword });
    },

    /** Needs the current password. Other browsers are logged out; this one stays logged in. */
    async changePassword({ password, newPassword }) {
      const bad = (password ? "" : t("צריך למלא סיסמה.")) || checkPassword(newPassword);
      return bad ? fail(bad) : send("POST", "password", { password, newPassword });
    },

    /** Deletes the account and everything saved in it. The password is asked again. */
    async deleteAccount(password) {
      return password ? send("DELETE", "me", { password }) : fail(t("צריך למלא סיסמה."));
    },

    /** { username, email, currency }, or null for a guest. Throws when the server can't answer, so a
     *  logged-in user is never mistaken for a guest because of a short connection problem. */
    async getUser() {
      const { status, data } = await api("GET", "me");
      if (status !== 200 || !data) throw new Error(friendlyAuthError(data?.error));
      return data.user;
    },
  };
}

/** { auth, user } for the current visitor, with one request. `user` is null for a guest, and `auth` is null when this
 *  site has no accounts server (guest mode only). Throws when the server can't answer. */
export async function getSession(api = createApi()) {
  const { status, data } = await api("GET", "me");
  if (status !== 0 && !data) return { auth: null, user: null }; // a static host answers with an HTML "not found" page
  if (status !== 200) throw new Error(friendlyAuthError(data.error));
  return { auth: createAuth(api), user: data.user };
}
