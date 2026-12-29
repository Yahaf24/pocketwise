// Planned budget against actual spending in each category (D19).

import { t } from "./i18n.js";
import { formatMoney } from "./engine.js";

export const CATEGORIES = [["food", t("אוכל")], ["transport", t("תחבורה")], ["clothes", t("ביגוד")], ["fun", t("בילויים")],
  ["subscriptions", t("מנויים")], ["other", t("אחר")]];
const NEAR = 0.9; // from 90% of the budget it is "close to the limit"

/**
 * One row per category that has a budget or an expense. All agorot. `budgets` is { category: agorot }.
 * status: "none" (no budget set), "ok", "near" or "over".
 */
export function categoryRows(expenses, budgets) {
  return CATEGORIES.map(([id, label]) => {
    const actual = expenses.filter((e) => (e.category ?? "other") === id).reduce((sum, e) => sum + e.amount, 0);
    const planned = budgets[id] > 0 ? budgets[id] : null;
    const status = planned === null ? "none" : actual > planned ? "over" : actual >= NEAR * planned ? "near" : "ok";
    return { id, label, actual, planned, left: planned === null ? null : planned - actual, status };
  }).filter((row) => row.actual || row.planned);
}

const MARKS = { near: "⚠", over: "⛔" };

function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

/** "Food: planned ₪1,200, spent ₪950, ₪250 left". */
function sentence({ label, planned, actual, left, status }) {
  if (status === "none") return t("{name}: הוצאתם {actual}. לא הוגדר תקציב.", { name: label, actual: formatMoney(actual) });
  const values = { name: label, planned: formatMoney(planned), actual: formatMoney(actual), left: formatMoney(Math.abs(left)) };
  if (status === "over") return t("⛔ {name}: מתוכנן {planned}, בפועל {actual}. חריגה של {left}.", values);
  if (status === "near") return t("⚠ {name}: מתוכנן {planned}, בפועל {actual}. קרוב לתקרה, נשאר {left}.", values);
  return t("{name}: מתוכנן {planned}, בפועל {actual}. נשאר {left}.", values);
}

/** A round number above the biggest amount, for the top of the scale. */
function scaleTop(max) {
  const step = 10 ** Math.floor(Math.log10(max || 1));
  return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((n) => n * step).find((n) => n >= max);
}

export function renderCategoryChart(box, rows) {
  if (!rows.length) {
    box.replaceChildren(el("p", "muted", t("עוד אין הוצאות או תקציב להציג.")));
    return;
  }
  const top = scaleTop(Math.max(...rows.flatMap((r) => [r.actual, r.planned ?? 0])));
  const detail = el("p", "chart-detail", t("לחצו על קטגוריה כדי לראות כמה נשאר."));
  detail.setAttribute("aria-live", "polite");
  const bar = (className, value) => {
    const node = el("span", className);
    node.style.height = `${(100 * value) / top}%`;
    return node;
  };
  const groups = rows.map((row) => {
    const group = el("button", `chart-group ${row.status}`,
      el("span", "chart-bars", bar("planned", row.planned ?? 0), bar("actual", row.actual)),
      el("span", "chart-name", `${MARKS[row.status] ?? ""} ${row.label}`.trim()),
      el("span", "chart-none", row.status === "none" ? t("בלי תקציב") : ""));
    group.type = "button";
    group.title = sentence(row);
    group.setAttribute("aria-label", sentence(row));
    const show = () => { detail.textContent = sentence(row); detail.className = `chart-detail ${row.status}`; };
    for (const event of ["click", "mouseenter", "focus"]) group.addEventListener(event, show);
    return group;
  });
  const axis = el("div", "chart-axis", ...[1, 0.5, 0].map((part) => el("bdi", "", formatMoney(top * part))));
  const alerts = rows.filter((r) => r.status === "near" || r.status === "over")
    .map((r) => el("p", `chart-alert ${r.status}`, sentence(r)));
  const key = (className, label) => el("li", className, label);
  box.replaceChildren(el("div", "chart", axis, el("div", "chart-groups", ...groups)),
    el("ul", "chart-legend", key("planned", t("תקציב מתוכנן")), key("actual", t("הוצאות בפועל")),
      key("near", t("⚠ קרוב לתקרה")), key("over", t("⛔ חריגה"))),
    detail, ...alerts);
}
