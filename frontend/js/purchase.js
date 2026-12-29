// "Is it worth buying?" (D16). Advice from the user's own budget: it suggests, and never decides or forbids
// (CLAUDE.md rule 9). Nothing is saved or sent anywhere.

import { t } from "./i18n.js";
import { assess, formatMoney, monthlySummary, parseAmount } from "./engine.js";

/**
 * What is left this month after expenses and saving, and what that says about this price. All agorot.
 * Saving is the goal's monthly amount (or the confirmed plan's), or what was actually saved this month if more.
 * "ok": it fits now. "wait": in `months` months of the usual spare money. "later": nothing is spare at the moment.
 */
export function advise(price, { income, expenses, goal, plan, savedThisMonth = 0, spentOnce = 0, otherSaving = 0 }, today) {
  const { total_expenses: spent, balance } = monthlySummary(income, expenses);
  const needed = goal ? plan?.monthly ?? assess(income, expenses, goal, today).required_monthly ?? 0 : 0;
  const saving = Math.max(needed, savedThisMonth) + otherSaving; // otherSaving: the goals beside the main one (D23)
  const numbers = { income, spent, saving, left: balance - saving - spentOnce };
  if (price <= numbers.left) return { ...numbers, kind: "ok", months: 0 };
  const usual = balance - needed - otherSaving;
  if (usual > 0) return { ...numbers, kind: "wait", months: Math.ceil(price / usual) };
  return { ...numbers, kind: "later", months: null };
}

function words({ kind, months }) {
  if (kind === "ok") return [t("נראה שזה מתאים עכשיו ❤️"), t("זה נכנס במה שנשאר לכם החודש, והחיסכון ממשיך כרגיל.")];
  if (kind === "later") {
    return [t("אולי כדאי לחכות קצת 🌱"), t("כרגע לא נשאר סכום פנוי. אפשר לבדוק שוב בחודש הבא, כשמשהו משתנה.")];
  }
  if (months === 1) return [t("אולי בחודש הבא ✨"), t("אם תחכו לחודש הבא, זה יכול להתאים בלי לגעת בחיסכון.")];
  return [t("אולי שווה לחכות קצת ✨"),
    t("אם תשימו בצד את מה שנשאר בכל חודש, זה יתאים בעוד {months} חודשים בלי לגעת בחיסכון.", { months })];
}

function node(tag, text, className = "") {
  const e = document.createElement(tag);
  e.textContent = text;
  e.className = className;
  return e;
}

/** `current()` returns the budget as it is now: { income, expenses, goal (as the engine expects it), plan, savedThisMonth }. */
export function setUpPurchase(current, today) {
  const form = document.getElementById("purchase-form");
  if (!form) return;
  const result = document.getElementById("purchase-result");
  const error = document.getElementById("purchase-error");
  form.addEventListener("input", () => { result.replaceChildren(); error.textContent = ""; });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = form.elements.name.value.trim(), price = parseAmount(form.elements.price.value);
    result.replaceChildren();
    error.textContent = !name || !price ? t("צריך לכתוב מה רוצים לקנות וכמה זה עולה.") : "";
    if (error.textContent) return;
    const advice = advise(price, current(), today());
    const [title, text] = words(advice);
    const numbers = document.createElement("dl");
    for (const [label, value] of [[t("הכנסות בחודש"), advice.income], [t("הוצאות בחודש"), advice.spent],
      [t("לחיסכון החודש"), advice.saving], ...(advice.left >= 0 ? [[t("נשאר"), advice.left]] : [])]) { // no minus figure: the words already say nothing is spare
      const amount = node("dd", "");
      amount.append(node("bdi", formatMoney(value)));
      numbers.append(node("dt", label), amount);
    }
    result.replaceChildren(node("h3", title), node("p", text), numbers,
      node("p", t("זו רק הצעה לפי המספרים שהזנתם. ההחלטה תמיד שלכם."), "muted"));
  });
}
