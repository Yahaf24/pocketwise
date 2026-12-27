// "Is it worth buying?" (D16): for something one could do without. Nothing is saved.
// The answer comes from the user's own budget, and the words suggest, never forbid (CLAUDE.md rule 9).
// PocketWise has no price or quality data, so it names no "best shop": it links to comparison searches.

import { t } from "./i18n.js";
import { MAX_AMOUNT_AGOROT, assess, formatMoney, monthlySummary, parseAmount } from "./engine.js";

/**
 * What is left each month after the goal (or the confirmed plan), and what that says about this price. All agorot.
 * "ok": it fits this month. "wait": saving the spare money for a few months covers it. "careful": nothing is spare now.
 */
export function advise(price, { income, expenses, goal, plan }, today) {
  const { balance } = monthlySummary(income, expenses);
  const needed = goal ? plan?.monthly ?? assess(income, expenses, goal, today).required_monthly ?? 0 : 0;
  const spare = balance - needed;
  if (price <= spare) return { kind: "ok", spare, months: 1 };
  if (spare > 0) return { kind: "wait", spare, months: Math.ceil(price / spare) };
  return { kind: "careful", spare, months: null };
}

const TIPS = {
  perfume: () => t("להשוות לפי אותו נפח (מ״ל) ואותו סוג בושם, ולקנות ממוכר מורשה."),
  clothes: () => t("לבדוק את הרכב הבד, המידות ואפשרות ההחלפה."),
  electronics: () => t("לבדוק שיש אחריות של יבואן רשמי ושהדגם זהה."),
  other: () => t("לקרוא ביקורות ולבדוק אפשרות החזרה, לא רק את המחיר."),
};

export function searchLinks(name) {
  const q = encodeURIComponent(name);
  return [["זאפ", `https://www.zap.co.il/search.aspx?keyword=${q}`], ["Google Shopping", `https://www.google.com/search?tbm=shop&q=${q}`]];
}

function words({ kind, spare, months }, hasGoal) {
  if (kind === "ok") {
    return [t("אפשר לקנות ❤️"),
      hasGoal ? t("זה נכנס במה שנשאר לכם החודש, גם אחרי החיסכון ליעד.") : t("זה נכנס במה שנשאר לכם החודש.")];
  }
  if (kind === "wait") {
    return [t("שווה לחכות קצת ✨"),
      t("אם תשימו בצד את מה שנשאר בכל חודש ({amount}), תוכלו לקנות בעוד {months} חודשים בלי לגעת ביעד. ההחלטה שלכם.",
        { amount: formatMoney(spare), months })];
  }
  return [t("אולי בחודש הבא 🌱"),
    hasGoal ? t("החודש אין סכום פנוי מעבר ליעד. אפשר לדחות, ולבדוק שוב כשמשהו משתנה. ההחלטה שלכם.")
      : t("החודש לא נשאר סכום פנוי. אפשר לדחות, ולבדוק שוב כשמשהו משתנה. ההחלטה שלכם.")];
}

function node(tag, text) {
  const e = document.createElement(tag);
  e.textContent = text;
  return e;
}

/** `current()` returns the budget as it is now: { income, expenses, goal (as the engine expects it), plan }. */
export function setUpPurchase(current, today) {
  const form = document.getElementById("purchase-form");
  if (!form) return;
  const result = document.getElementById("purchase-result");
  const error = document.getElementById("purchase-error");
  form.addEventListener("input", () => { result.replaceChildren(); error.textContent = ""; });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const { name, price, category } = form.elements;
    const amount = parseAmount(price.value);
    result.replaceChildren();
    error.textContent = !name.value.trim() || !amount || amount > MAX_AMOUNT_AGOROT ? t("צריך לכתוב מה רוצים לקנות וכמה זה עולה.") : "";
    if (error.textContent) return;
    const budget = current();
    const [title, text] = words(advise(amount, budget, today()), Boolean(budget.goal));
    const links = document.createElement("div");
    links.className = "links";
    links.append(...searchLinks(name.value.trim()).map(([label, href]) => {
      const a = node("a", label === "זאפ" ? t("חיפוש בזאפ") : t("חיפוש ב-Google Shopping"));
      Object.assign(a, { href, target: "_blank", rel: "noopener noreferrer" });
      return a;
    }));
    result.replaceChildren(node("h3", title), node("p", text),
      node("p", t("איפה לקנות? כדאי להשוות מחירים ואיכות:")), links, node("p", (TIPS[category.value] ?? TIPS.other)()));
  });
}
