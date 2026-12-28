// The first visit, after choosing a language: sign up, log in, or continue without an account.
// Shown once in each browser.

import { t } from "./i18n.js";

const LANG_KEY = "pocketwise.lang";
const WELCOMED_KEY = "pocketwise.welcomed";

export function showWelcome() {
  try {
    // No language yet: its page is open now, and reloads when one is picked.
    if (!localStorage.getItem(LANG_KEY) || localStorage.getItem(WELCOMED_KEY)) return;
  } catch {
    return; // the browser can't remember the answer, so don't ask on every visit
  }
  const dialog = document.createElement("dialog");
  dialog.className = "lang-dialog first";
  dialog.setAttribute("aria-labelledby", "welcome-title");
  const add = (tag, text, properties = {}) => {
    const node = Object.assign(document.createElement(tag), { textContent: text }, properties);
    dialog.append(node);
    return node;
  };
  const answered = () => localStorage.setItem(WELCOMED_KEY, "1");

  add("img", "", { src: "img/logo.svg", alt: "", width: 72, height: 72 });
  add("h2", t("ברוכים הבאים ל-PocketWise"), { id: "welcome-title" });
  add("p", t("עם חשבון הנתונים נשמרים ונגישים מכל מכשיר. בלי חשבון הם נשמרים רק בדפדפן הזה."), { className: "muted" });
  add("a", t("הרשמה"), { href: "auth/signup.html", className: "button primary" }).addEventListener("click", answered);
  add("a", t("התחברות"), { href: "auth/login.html", className: "button secondary" }).addEventListener("click", answered);
  add("button", t("להמשיך בלי חשבון"), { type: "button", className: "secondary" })
    .addEventListener("click", () => { answered(); dialog.close(); });

  dialog.addEventListener("cancel", (event) => event.preventDefault());
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}
