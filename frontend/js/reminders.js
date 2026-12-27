// Gentle reminders (D15): cards on the home screen, and notifications the user can turn on.
// The tone never pushes, blames or says what we saw the user do: an invitation, not a demand (CLAUDE.md rule 9).

import { lang, t } from "./i18n.js";

const LAST_VISIT = "pocketwise.lastVisit";
export const AWAY_DAYS = 3;

/** The home screen cards: a welcome back after a few days, and how far the goal already is. */
export function nudges({ daysAway, goalName, saved = 0, target = 0 }) {
  const cards = [];
  if (daysAway >= AWAY_DAYS) {
    cards.push({ kind: "welcome", title: t("התגעגענו אליכם ❤️"),
      text: t("טוב שחזרתם. אפשר להמשיך בדיוק מאיפה שעצרתם, בקצב שלכם.") });
  }
  if (target > 0 && saved > 0 && saved < target) {
    const percent = Math.max(1, Math.floor((100 * saved) / target));
    cards.push({ kind: "achievement", title: t("כל צעד נספר ✨"),
      text: t("כבר עברתם {percent}% מהדרך אל „{name}”.", { percent, name: goalName }) });
  }
  return cards;
}

/** Whole days since the last visit in this browser (0 on the first one), and remember this visit. */
export function daysSinceLastVisit(now = Date.now()) {
  try {
    const last = Number(localStorage.getItem(LAST_VISIT));
    localStorage.setItem(LAST_VISIT, String(now));
    return last > 0 ? Math.floor((now - last) / 86_400_000) : 0;
  } catch {
    return 0;
  }
}

// ---------- notifications (accounts only: the server is what sends them) ----------
const supported = () => typeof navigator !== "undefined" && "serviceWorker" in navigator
  && typeof window !== "undefined" && "PushManager" in window && "Notification" in window;

async function call(method, path, body) {
  const response = await fetch(`/api/reminders${path}`, {
    method, credentials: "same-origin",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new Error(t("לא הצלחנו לשמור את הבחירה. נסו שוב."));
  return response.json();
}

async function currentSubscription() {
  const registration = await navigator.serviceWorker.getRegistration("/");
  return registration ? registration.pushManager.getSubscription() : null;
}

const toBytes = (base64url) => Uint8Array.from(atob(base64url.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function save(subscription) {
  const { endpoint, keys } = subscription.toJSON();
  await call("PUT", "/subscription", { endpoint, keys, lang });
}

/** Ask the browser for permission, then tell the server where to send. False when the user says no. */
export async function turnOn(publicKey) {
  if (await Notification.requestPermission() !== "granted") return false;
  await navigator.serviceWorker.register("/sw.js");
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription()
    ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(publicKey) });
  await save(subscription);
  return true;
}

/** Stop the notifications on this device. Also used on logout, so the next person doesn't get them. */
export async function turnOff() {
  if (!supported()) return;
  const subscription = await currentSubscription();
  if (!subscription) return;
  await call("DELETE", "/subscription", { endpoint: subscription.endpoint });
  await subscription.unsubscribe();
}

/** The reminders card in the settings. Stays hidden where reminders can't work. */
export async function setUpReminderSettings(user, say) {
  const card = document.getElementById("reminders");
  if (!card || !supported()) return;
  let publicKey;
  try {
    publicKey = user ? (await call("GET", "")).key : null;
  } catch {
    return; // a site without the reminders server, such as the guest-only copy
  }
  const button = document.getElementById("reminders-toggle");
  const state = document.getElementById("reminders-state");
  if (!user) {
    state.textContent = t("תזכורות זמינות עם חשבון.");
    button.hidden = true;
    card.hidden = false;
    return;
  }
  if (!publicKey) return;

  const show = (on) => {
    button.textContent = on ? t("כיבוי התזכורות") : t("כן, להזכיר לי");
    button.dataset.on = on ? "1" : "";
    state.textContent = on ? t("התזכורות פועלות במכשיר הזה.") : t("התזכורות כבויות.");
  };
  const subscription = await currentSubscription();
  show(Boolean(subscription) && Notification.permission === "granted");
  if (button.dataset.on) await save(subscription).catch(() => {}); // counts as a visit, and keeps the language current
  button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      if (button.dataset.on) { await turnOff(); show(false); }
      else if (await turnOn(publicKey)) show(true);
      else state.textContent = t("ההתראות חסומות בדפדפן. אפשר לאפשר אותן בהגדרות הדפדפן.");
    } catch (e) {
      say(e.message, "error");
    } finally {
      button.disabled = false;
    }
  });
  card.hidden = false;
}
