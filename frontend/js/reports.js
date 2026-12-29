// The reports screen (D21): a period, what was spent and saved in it, by category, and a searchable list.

import { t, locale } from "./i18n.js";
import { formatMoney, parseAmount } from "./engine.js";
import { CATEGORIES, categoryName, categoryTile } from "./category-chart.js";
import { byCategory, categoryChanges, change, filterItems, inRange, insights, monthHistory, monthSeries, monthSpending, monthSummary,
  periodRange, previousRange, total }
  from "./reports-data.js";

import { shekels, toCsv } from "./reports-export.js";

const $ = (id) => document.getElementById(id);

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

const monthName = (iso, month = "long") =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString(locale, { month, timeZone: "UTC" });

/** "+₪310 (775%)", left to right inside Hebrew and Arabic. */
function delta({ diff, percent }) {
  if (!diff) return money(0);
  const node = el("bdi", "", `${diff > 0 ? "+" : "−"}${formatMoney(Math.abs(diff))}${percent === null ? "" : ` (${Math.abs(percent)}%)`}`);
  node.dir = "ltr";
  return node;
}

const INSIGHTS = {
  planReached: (v) => t("כל הכבוד! החודש חסכתם {amount}, לפי התוכנית או יותר.", v),
  planLeft: (v) => t("נשאר לחסוך {amount} כדי להגיע לסכום המתוכנן החודש.", v),
  saved: (v) => t("החודש חסכתם {amount}. כל צעד נחשב.", v),
  spentLess: (v) => t("ההוצאות החד-פעמיות נמוכות ב-{amount} מהחודש הקודם.", v),
  rise: (v) => t("נקודה לבדיקה: בקטגוריה {name} ההוצאות החד-פעמיות עלו ב-{amount} לעומת החודש הקודם.", v),
  top: (v) => t("הקטגוריה הגדולה החודש: {name}, {amount} ({percent} מההוצאות).", v),
  over: (v) => t("בקטגוריה {name} יצאו {amount} יותר מהתכנון. אפשר לעדכן את התקציב או לשים לב בהמשך.", v),
  flexible: (v) => t("{amount} מההוצאות החודש גמישות ({percent}). אם תרצו לפנות כסף, אפשר להתחיל שם.", v),
};

/** Comparison between months, a chart of the last six, changes by category and what they suggest. */
function renderTrends({ expenses, gifts: oneTime, contributions, plan, categoryBudgets }, today) {
  const series = monthSeries(oneTime, contributions, today), current = series.at(-1);
  const known = series.filter((m) => m.spent !== null || m.saved !== null);
  const top = Math.max(1, ...known.flatMap((m) => [m.spent ?? 0, m.saved ?? 0]));
  const compare = (now, before) => (now === null || before === null ? null
    : { diff: now - before, percent: before ? Math.round((100 * (now - before)) / before) : null });

  const detail = el("p", "chart-detail", t("לחצו על חודש כדי לראות את הפרטים."));
  detail.setAttribute("aria-live", "polite");
  const bar = (className, value) => {
    const node = el("span", className);
    node.style.height = `${(100 * (value ?? 0)) / top}%`;
    return node;
  };
  const amount = (value) => (value === null ? t("אין נתונים") : formatMoney(value));
  $("report-chart").replaceChildren(...series.map((m) => {
    const text = t("{month}: הוצאות חד-פעמיות {spent}, חיסכון {saved}.",
      { month: monthName(m.from), spent: amount(m.spent), saved: amount(m.saved) });
    const group = el("button", "trend-month", el("span", "trend-bars", bar("spent", m.spent), bar("saved", m.saved)),
      el("span", "trend-name", monthName(m.from, "short")));
    group.type = "button";
    group.setAttribute("aria-label", text);
    group.addEventListener("click", () => { detail.textContent = text; });
    return group;
  }));
  $("report-chart-detail").replaceChildren(detail);

  const earlier = known.filter((m) => m !== current).reverse();
  $("report-months-empty").hidden = earlier.length > 0;
  $("report-months").hidden = !earlier.length;
  const cell = (now, before) => { const c = compare(now, before); return el("td", "", c ? delta(c) : "—"); };
  $("report-months").tBodies[0].replaceChildren(...earlier.map((m) =>
    el("tr", "", el("th", "", monthName(m.from)), cell(current.spent, m.spent), cell(current.saved, m.saved))));

  const range = periodRange("month", today);
  const changes = categoryChanges(inRange(oneTime, range), inRange(oneTime, previousRange("month", range)));
  const hasEarlier = inRange(oneTime, previousRange("month", range)).length > 0;
  $("report-changes").replaceChildren(...(changes.length ? changes.map((c) => el("li", "", categoryTile(c.id),
    el("span", "name", categoryName(c.id), el("small", "", c.diff > 0 ? t("עלייה") : t("ירידה"))), delta(c)))
    : [el("li", "muted", hasEarlier ? t("אין שינוי לעומת החודש הקודם.") : t("אין מספיק נתונים להשוואה עם החודש הקודם."))]));

  const found = insights({ expenses, oneTime, contributions, plan, budgets: categoryBudgets }, today);
  $("report-insights").replaceChildren(...(found.length ? found.map((i) => el("li", "", INSIGHTS[i.type]({
    name: categoryName(i.id), amount: formatMoney(i.amount), percent: `${i.percent}%` })))
    : [el("li", "muted", t("עוד אין מספיק נתונים לתובנות. אחרי שתוסיפו הוצאות או חיסכון הן יופיעו כאן."))]));
}

/** Each recorded month: income, fixed expenses, one-time expenses and their sum, with the fixed ones on request. */
function renderHistory(months) {
  $("report-history-empty").hidden = months.length > 0;
  // Which months were open stays as it was when the report is drawn again.
  const open = new Set([...$("report-history").querySelectorAll("details[open]")].map((d) => d.dataset.month));
  $("report-history").replaceChildren(...months.map((m) => {
    const name = new Date(`${m.from}T00:00:00Z`).toLocaleDateString(locale, { month: "long", year: "numeric", timeZone: "UTC" });
    const details = el("details", "", el("summary", "", t("ההוצאות הקבועות של החודש")),
      el("ul", "expenses", ...(m.expenses.length ? m.expenses.map((e) => el("li", "", categoryTile(e.category),
        el("span", "name", e.name, el("small", "", categoryName(e.category))), money(e.amount)))
        : [el("li", "muted", t("לא נמצאו הוצאות."))])));
    details.dataset.month = m.month;
    details.open = open.has(m.month);
    return el("li", "", el("h3", "", name),
      ...(m.recorded ? [] : [el("p", "muted", t("לא נרשם שינוי בחודש הזה, לכן מוצגים הנתונים מהעדכון האחרון לפניו."))]),
      el("dl", "", ...pairs([[t("הכנסות"), money(m.income)], [t("הוצאות קבועות"), money(m.fixed)],
        [t("הוצאות חד-פעמיות"), money(m.once)], [t("סך ההוצאות"), money(m.spent)]])),
      details);
  }));
}

export function setUpReports(getState, today) {
  let shown = null; // what the report holds now, for the Excel file

  const period = () => {
    const kind = $("report-period").value;
    if (kind !== "custom") return { kind, ...periodRange(kind, today()) };
    return { kind, from: $("report-from").value, to: $("report-to").value };
  };
  const amountIn = (id) => ($(id).value.trim() ? parseAmount($(id).value.trim()) : null);

  function render() {
    // Hidden categories stay here, so older expenses can still be found.
    const chosen = $("report-category").value;
    $("report-category").replaceChildren(new Option(t("כל הקטגוריות"), ""), ...CATEGORIES.map(([id, label]) => new Option(label, id)));
    $("report-category").value = chosen;
    renderTrends(getState(), today());
    const { income, expenses, gifts: oneTime, contributions, plan, history = [] } = getState();
    const months = monthHistory(history, oneTime, today());
    renderHistory(months);
    const range = period(), { kind, from, to } = range;
    $("report-custom").hidden = kind !== "custom";
    const valid = Boolean(from && to && from <= to);
    $("report-error").textContent = valid ? "" : t("צריך לבחור תאריך התחלה ותאריך סיום, בסדר הזה.");
    $("report-body").hidden = !valid;
    $("report-pdf").disabled = $("report-excel").disabled = !valid;
    if (!valid) return;

    // Monthly expenses have no dates, so they belong only to the current month.
    const isMonth = kind === "month";
    const once = inRange(oneTime, range), saved = inRange(contributions, range);
    const items = isMonth ? monthSpending(expenses, oneTime, today()) : once;
    shown = { from, to, items, saved };
    $("report-range").textContent = `${showDate(from)} – ${showDate(to)}`;
    $("report-note").textContent = isMonth ? t("כולל ההוצאות החודשיות וההוצאות החד-פעמיות של החודש.")
      : t("כולל רק הוצאות חד-פעמיות עם תאריך. להוצאות החודשיות אין תאריך, ולכן הן מופיעות בדוח של החודש.");

    $("report-totals").replaceChildren(...pairs([[t("הוצאות בתקופה"), money(total(items))], [t("חיסכון שנרשם בתקופה"), money(total(saved))]]));
    const before = previousRange(kind === "custom" ? "days" : kind, range);
    $("report-compare").replaceChildren(
      comparison(t("הוצאות חד-פעמיות"), once, inRange(oneTime, before)),
      comparison(t("חיסכון"), saved, inRange(contributions, before)),
      // Income and everything spent can be compared once the month before has a record.
      ...(!isMonth ? [] : months.length > 1
        ? [comparison(t("הכנסות"), [{ amount: income }], [{ amount: months[1].income }]),
          comparison(t("סך ההוצאות"), items, [{ amount: months[1].spent }])]
        : [el("p", "muted", t("עוד אין היסטוריה של החודש הקודם להשוואת ההכנסות וסך ההוצאות."))]),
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
        el("span", "report-name", categoryName(group.id)), money(group.amount), bar);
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
        el("span", "name", e.name, el("small", "", `${categoryName(e.category)} · ${e.date ? showDate(e.date) : t("כל חודש")}`)),
        money(e.amount)))
      : [el("li", "muted", t("לא נמצאו הוצאות."))]));
  }

  /** Every expense and saving of the chosen period, whatever the search shows. */
  function downloadExcel() {
    const { from, to, items, saved } = shown;
    const rows = [[t("סוג"), t("תאריך"), t("שם ההוצאה"), t("קטגוריה"), t("חיונית או גמישה"), t("סכום")],
      ...items.map((e) => [e.date ? t("חד-פעמית") : t("כל חודש"), e.date ?? "", e.name, categoryName(e.category),
        e.kind === "essential" ? t("חיונית") : t("גמישה"), shekels(e.amount)]),
      ...saved.map((s) => [t("חיסכון"), s.date, "", "", "", shekels(s.amount)])];
    const link = el("a");
    link.href = URL.createObjectURL(new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" }));
    link.download = `pocketwise-${from}-${to}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  $("report-excel").addEventListener("click", downloadExcel);
  // The browser makes the PDF: css/reports.css lays the page out for it.
  $("report-pdf").addEventListener("click", () => print());
  addEventListener("beforeprint", () => {
    $("report-printed").textContent = t("הופק בתאריך {date}", { date: showDate(today()) });
  });

  $("report-from").value = periodRange("month", today()).from;
  $("report-to").value = today();
  for (const id of ["report-period", "report-from", "report-to", "report-text", "report-category", "report-min", "report-max"])
    $(id).addEventListener("input", render);
  return render;
}
