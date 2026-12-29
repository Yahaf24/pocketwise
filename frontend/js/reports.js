// The reports screen (D21): a period, what was spent and saved in it, by category, and a searchable list.

import { t, locale } from "./i18n.js";
import { formatMoney, parseAmount } from "./engine.js";
import { CATEGORIES, categoryTile } from "./category-chart.js";
import { byCategory, change, filterItems, inRange, monthSpending, monthSummary, periodRange, previousRange, total }
  from "./reports-data.js";

const $ = (id) => document.getElementById(id);
const NAMES = Object.fromEntries(CATEGORIES.map(([id, label]) => [id, label]));

function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}
function money(agorot) {
  const node = el("bdi", "", formatMoney(agorot));
  node.dir = "ltr";
  return node;
}
const showDate = (iso) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString(locale, { day: "numeric", month: "numeric", year: "numeric", timeZone: "UTC" });
const pairs = (list) => list.flatMap(([label, value]) => [el("dt", "", label), el("dd", "", value)]);

/** One line comparing with the period before, in shekels and percent. */
function comparison(label, now, before) {
  const c = change(now, before);
  if (!c) return el("p", "muted", t("{name}: אין מספיק נתונים להשוואה עם התקופה הקודמת.", { name: label }));
  if (!c.diff) return el("p", "", t("{name}: בלי שינוי לעומת התקופה הקודמת.", { name: label }));
  const values = { name: label, amount: formatMoney(Math.abs(c.diff)), percent: c.percent === null ? "—" : `${Math.abs(c.percent)}%` };
  return el("p", "", c.diff > 0 ? t("{name}: עלייה של {amount} ({percent}) לעומת התקופה הקודמת.", values)
    : t("{name}: ירידה של {amount} ({percent}) לעומת התקופה הקודמת.", values));
}

export function setUpReports(getState, today) {
  const period = () => {
    const kind = $("report-period").value;
    if (kind !== "custom") return { kind, ...periodRange(kind, today()) };
    return { kind, from: $("report-from").value, to: $("report-to").value };
  };
  const amountIn = (id) => ($(id).value.trim() ? parseAmount($(id).value.trim()) : null);

  function render() {
    const { income, expenses, gifts: oneTime, contributions, plan } = getState();
    const range = period(), { kind, from, to } = range;
    $("report-custom").hidden = kind !== "custom";
    const valid = Boolean(from && to && from <= to);
    $("report-error").textContent = valid ? "" : t("צריך לבחור תאריך התחלה ותאריך סיום, בסדר הזה.");
    $("report-body").hidden = !valid;
    if (!valid) return;

    // Monthly expenses have no dates, so they belong only to the current month.
    const isMonth = kind === "month";
    const once = inRange(oneTime, range), saved = inRange(contributions, range);
    const items = isMonth ? monthSpending(expenses, oneTime, today()) : once;
    $("report-range").textContent = `${showDate(from)} – ${showDate(to)}`;
    $("report-note").textContent = isMonth ? t("כולל ההוצאות החודשיות וההוצאות החד-פעמיות של החודש.")
      : t("כולל רק הוצאות חד-פעמיות עם תאריך. להוצאות החודשיות אין תאריך, ולכן הן מופיעות בדוח של החודש.");

    $("report-totals").replaceChildren(...pairs([[t("הוצאות בתקופה"), money(total(items))], [t("חיסכון שנרשם בתקופה"), money(total(saved))]]));
    const before = previousRange(kind === "custom" ? "days" : kind, range);
    $("report-compare").replaceChildren(
      comparison(t("הוצאות חד-פעמיות"), once, inRange(oneTime, before)),
      comparison(t("חיסכון"), saved, inRange(contributions, before)),
      ...(to > today() ? [el("p", "muted", t("התקופה הנוכחית עוד לא הסתיימה."))] : []));

    $("report-month").hidden = !isMonth;
    if (isMonth) {
      const s = monthSummary({ income, expenses, oneTime, contributions, plan }, today());
      $("report-summary").replaceChildren(...pairs([[t("הכנסות"), money(s.income)], [t("הוצאות"), money(s.spent)],
        [t("חיסכון בפועל"), money(s.saved)], [t("חיסכון מתוכנן"), s.planned === null ? t("אין תוכנית") : money(s.planned)],
        [s.left < 0 ? t("חסר") : t("יתרה"), money(Math.abs(s.left))]]));
      $("report-fixed").replaceChildren(...pairs([
        [t("הוצאות חיוניות"), money(total(expenses.filter((e) => e.kind === "essential")))],
        [t("הוצאות גמישות"), money(total(expenses.filter((e) => e.kind === "flexible")))],
        [t("מתוכן מנויים"), money(total(expenses.filter((e) => e.category === "subscriptions")))]]));
    }

    const groups = byCategory(items);
    $("report-categories").replaceChildren(...(groups.length ? groups.map((group) => {
      const bar = el("span", "report-bar", el("span"));
      bar.firstChild.style.width = `${(100 * group.amount) / (groups[0].amount || 1)}%`;
      const button = el("button", "report-category", categoryTile(group.id),
        el("span", "report-name", NAMES[group.id] ?? NAMES.other), money(group.amount), bar);
      button.type = "button";
      button.addEventListener("click", () => {
        $("report-category").value = group.id;
        renderList(items);
        $("report-search").scrollIntoView({ block: "start" });
      });
      return el("li", "", button);
    }) : [el("li", "muted", t("אין הוצאות בתקופה הזאת."))]));
    renderList(items);
  }

  function renderList(items) {
    const found = filterItems(items, { text: $("report-text").value, category: $("report-category").value,
      min: amountIn("report-min"), max: amountIn("report-max") });
    $("report-found").replaceChildren(t("סך התוצאות: "), money(total(found)));
    $("report-list").replaceChildren(...(found.length
      ? [...found].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")).map((e) => el("li", "", categoryTile(e.category ?? "other"),
        el("span", "name", e.name, el("small", "", `${NAMES[e.category ?? "other"]} · ${e.date ? showDate(e.date) : t("כל חודש")}`)),
        money(e.amount)))
      : [el("li", "muted", t("לא נמצאו הוצאות."))]));
  }

  $("report-category").append(new Option(t("כל הקטגוריות"), ""), ...CATEGORIES.map(([id, label]) => new Option(label, id)));
  $("report-from").value = periodRange("month", today()).from;
  $("report-to").value = today();
  for (const id of ["report-period", "report-from", "report-to", "report-text", "report-category", "report-min", "report-max"])
    $(id).addEventListener("input", render);
  return render;
}
