// Expense categories (D19): their names, colours and icons, and the planned budget of each against what is spent.

import { t } from "./i18n.js";
import { formatMoney } from "./engine.js";

/**
 * [id, name, colour]. The id is what is saved, so it never changes; the icon is img/icons.svg#cat-<id>.
 * The same ids are listed in storage.js and backend/app/budget.py.
 */
export const BUILT_IN = [
  ["food", t("מזון וקניות בסופר"), "#D9603B"],
  ["restaurants", t("מסעדות ובתי קפה"), "#C2410C"],
  ["rent", t("שכר דירה"), "#4F46E5"],
  ["utilities", t("חשמל, מים וחשבונות"), "#CA8A04"],
  ["home", t("קניות לבית"), "#92684B"],
  ["transport", t("תחבורה ודלק"), "#2563EB"],
  ["tuition", t("שכר לימוד"), "#4338CA"],
  ["supplies", t("ציוד לימודי"), "#0891B2"],
  ["health", t("בריאות ותרופות"), "#DC2626"],
  ["sport", t("ספורט וכושר"), "#16A34A"],
  ["clothes", t("ביגוד והנעלה"), "#DB2777"],
  ["jewelry", t("תכשיטים ואביזרים"), "#A855F7"],
  ["cosmetics", t("קוסמטיקה ואיפור"), "#E11D48"],
  ["perfume", t("בשמים"), "#9333EA"],
  ["care", t("טיפוח אישי"), "#0D9488"],
  ["salon", t("מספרות וטיפולי יופי"), "#C026D3"],
  ["fun", t("בילויים"), "#D97706"],
  ["events", t("אירועים וחגיגות"), "#EA580C"],
  ["travel", t("חופשות וטיולים"), "#0284C7"],
  ["subscriptions", t("מנויים"), "#059669"],
  ["electronics", t("אלקטרוניקה וטכנולוגיה"), "#475569"],
  ["presents", t("מתנות"), "#BE185D"],
  ["donations", t("תרומות"), "#E0455E"],
  ["pets", t("חיות מחמד"), "#A16207"],
  ["unexpected", t("הוצאות בלתי צפויות"), "#B45309"],
  ["other", t("אחר"), "#6B7280"],
];
const builtIn = () => BUILT_IN.map(([id, label, colour]) => [id, label, colour, id, false]);

/** [id, name, colour, icon, hidden] of every category as this user has it: their own come before "other". */
export const CATEGORIES = builtIn();

/** Rebuild CATEGORIES from what the user saved: [{ id, name, colour, icon, hidden }]. */
export function applyCategorySettings(settings) {
  const saved = new Map(settings.map((s) => [s.id, s]));
  const rows = builtIn().map((row) => {
    const s = saved.get(row[0]);
    return s ? [row[0], s.name ?? row[1], s.colour, s.icon, s.hidden] : row;
  });
  const own = settings.filter((s) => !BUILT_IN.some(([id]) => id === s.id)).map((s) => [s.id, s.name, s.colour, s.icon, s.hidden]);
  rows.splice(-1, 0, ...own);
  CATEGORIES.splice(0, CATEGORIES.length, ...rows);
}

const find = (id) => CATEGORIES.find((c) => c[0] === id) ?? CATEGORIES.at(-1);
export const categoryName = (id) => find(id)[1];
const NEAR = 0.9; // from 90% of the budget, most of it is used

/**
 * One row per category that has a budget or an expense. All agorot. `budgets` is { category: agorot }.
 * status: "none" (no budget set), "ok" (also exactly as planned, like rent), "near" or "over".
 */
export function categoryRows(expenses, budgets) {
  return CATEGORIES.map(([id, label, colour, , hidden]) => {
    const actual = expenses.filter((e) => (e.category ?? "other") === id).reduce((sum, e) => sum + e.amount, 0);
    const planned = budgets[id] > 0 ? budgets[id] : null;
    const status = planned === null ? "none" : actual > planned ? "over" : actual < planned && actual >= NEAR * planned ? "near" : "ok";
    return { id, label, colour, hidden, actual, planned, left: planned === null ? null : planned - actual, status };
  }).filter((row) => row.actual || (row.planned && !row.hidden)); // hiding never hides money that was spent
}

function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

/** The round coloured icon of a category. */
export function categoryTile(id) {
  const [, , colour, picture] = find(id);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  use.setAttribute("href", `img/icons.svg#cat-${picture}`);
  svg.append(use);
  const tile = el("span", "tile cat", svg);
  tile.style.setProperty("--c", colour);
  return tile;
}

/** "Food: planned ₪1,200, spent ₪950, ₪250 left". */
export function sentence({ label, planned, actual, left, status }) {
  if (status === "none") return t("{name}: הוצאתם {actual}. לא הוגדר תקציב.", { name: label, actual: formatMoney(actual) });
  const values = { name: label, planned: formatMoney(planned), actual: formatMoney(actual), left: formatMoney(Math.abs(left)) };
  if (status === "over") return t("{name}: מתוכנן {planned}, בפועל {actual}. {left} יותר מהתכנון.", values);
  if (status === "near") return t("{name}: מתוכנן {planned}, בפועל {actual}. כמעט כל התקציב נוצל, נשאר {left}.", values);
  if (left === 0) return t("{name}: מתוכנן {planned}, בפועל {actual}. בדיוק לפי התכנון.", values);
  return t("{name}: מתוכנן {planned}, בפועל {actual}. נשאר {left}.", values);
}

/** One line per category: icon, name, amounts and, when there is a budget, how much of it is used. */
export function renderCategoryChart(box, rows) {
  if (!rows.length) {
    box.replaceChildren(el("p", "muted", t("עוד אין הוצאות או תקציב להציג.")));
    return;
  }
  box.replaceChildren(el("ul", "usage", ...rows.map((row) => {
    const body = el("div", "usage-body", el("strong", "", row.label), el("span", "usage-text", sentence(row)));
    if (row.planned) {
      const percent = Math.floor((100 * row.actual) / row.planned);
      const bar = el("div", "usage-bar", el("span"));
      bar.setAttribute("role", "progressbar");
      bar.setAttribute("aria-label", row.label);
      bar.setAttribute("aria-valuemin", "0");
      bar.setAttribute("aria-valuemax", "100");
      bar.setAttribute("aria-valuenow", String(Math.min(100, percent)));
      bar.firstChild.style.width = `${Math.min(100, percent)}%`;
      body.append(el("div", "usage-line", bar, el("bdi", "usage-percent", `${percent}%`)));
    }
    return el("li", row.status, categoryTile(row.id), body);
  })));
}
