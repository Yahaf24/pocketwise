// The reports screen (D21): a period, what was spent and saved in it, by category, and a searchable list.

import { t, locale } from "./i18n.js";
import { earnedInMonth } from "./storage.js";
import { formatMoney, parseAmount } from "./engine.js";
import { CATEGORIES, categoryName, categoryTile } from "./category-chart.js";
import { byCategory, categoryChanges, change, compareCategories, filterItems, inRange, insights, mergeHistory, monthHistory,
  monthSeries, monthSummary, periodItems, periodRange, previousRange, spendingOf, total }
  from "./reports-data.js";

import { toXlsx } from "./reports-export.js";
import { reportPdf } from "./reports-pdf.js";
import { setUpMonthEditor } from "./month-editor.js";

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
  spentLessAll: (v) => t("סך ההוצאות נמוך ב-{amount} מהחודש הקודם.", v),
  riseAll: (v) => t("נקודה לבדיקה: בקטגוריה {name} ההוצאות עלו ב-{amount} לעומת החודש הקודם.", v),
  flexible: (v) => t("{amount} מההוצאות החודש גמישות ({percent}). אם תרצו לפנות כסף, אפשר להתחיל שם.", v),
};

const longMonth = (from) => new Date(`${from}T00:00:00Z`).toLocaleDateString(locale, { month: "long", year: "numeric", timeZone: "UTC" });

/** Fill a month select, keeping what was chosen when it is still there. */
function monthOptions(select, months, fallback) {
  const chosen = select.value;
  select.replaceChildren(...months.map((m) => new Option(longMonth(m.from), m.month)));
  select.value = months.some((m) => m.month === chosen) ? chosen : fallback;
}

/** Two months side by side, category by category. Returns them, or null without two months in the history. */
function renderCategoryComparison(months, oneTime, today) {
  const both = months.length > 1;
  $("report-compare-pickers").hidden = !both;
  $("report-changes-title").hidden = !both;
  $("report-changes-note").textContent = both ? t("כולל הוצאות קבועות וחד-פעמיות.") : t("הוצאות חד-פעמיות, לעומת החודש הקודם.");
  if (!both) {
    const range = periodRange("month", today), before = inRange(oneTime, previousRange("month", range));
    const changes = categoryChanges(inRange(oneTime, range), before);
    $("report-changes").replaceChildren(...(changes.length ? changes.map((c) => el("li", "", categoryTile(c.id),
      el("span", "name", categoryName(c.id), el("small", "", c.diff > 0 ? t("עלייה") : t("ירידה"))), delta(c)))
      : [el("li", "muted", before.length ? t("אין שינוי לעומת החודש הקודם.") : t("אין מספיק נתונים להשוואה עם החודש הקודם."))]));
    return null;
  }
  monthOptions($("report-compare-a"), months, months[0].month);
  monthOptions($("report-compare-b"), months, months[1].month);
  const a = months.find((m) => m.month === $("report-compare-a").value), b = months.find((m) => m.month === $("report-compare-b").value);
  const rows = compareCategories(spendingOf(a, oneTime), spendingOf(b, oneTime));
  const names = { a: longMonth(a.from), b: longMonth(b.from) };
  $("report-changes-title").textContent = t("{a} לעומת {b}", names);
  $("report-changes").replaceChildren(...(rows.length ? rows.map((row) => el("li", "", categoryTile(row.id),
    el("span", "name", categoryName(row.id),
      el("small", "", `${names.a}: ${formatMoney(row.now)}`), el("small", "", `${names.b}: ${formatMoney(row.before)}`)), delta(row)))
    : [el("li", "muted", t("אין הוצאות בתקופה הזאת."))]));
  return { a, b, rows };
}

/** Comparison between months, a chart of the last six, changes by category and what they suggest. */
function renderTrends({ expenses, gifts: oneTime, contributions, plan, categoryBudgets }, months, today) {
  const series = mergeHistory(monthSeries(oneTime, contributions, today), months), current = series.at(-1);
  const known = series.filter((m) => m.full || m.spent !== null || m.saved !== null);
  const top = Math.max(1, ...known.flatMap((m) => [m.income ?? 0, m.spent ?? 0, m.saved ?? 0]));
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
    const values = { month: monthName(m.from), income: amount(m.income), spent: amount(m.spent), saved: amount(m.saved) };
    const text = m.full ? t("{month}: הכנסות {income}, סך ההוצאות {spent}, חיסכון {saved}.", values)
      : t("{month}: הוצאות חד-פעמיות {spent}, חיסכון {saved}.", values);
    const group = el("button", "trend-month", el("span", "trend-bars", bar("income", m.income), bar("spent", m.spent), bar("saved", m.saved)),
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
  const cell = (now, before, note = "") => {
    const c = compare(now, before);
    return el("td", "", c ? delta(c) : "—", ...(c && note ? [el("small", "", note)] : []));
  };
  // A month from before the history has its dated expenses only, so only those are compared with it.
  $("report-months").tBodies[0].replaceChildren(...earlier.map((m) =>
    el("tr", "", el("th", "", monthName(m.from)), cell(current.income, m.income),
      m.full ? cell(current.spent, m.spent) : cell(current.once, m.once, t("חד-פעמיות בלבד")), cell(current.saved, m.saved))));

  const found = insights({ expenses, oneTime, contributions, plan, budgets: categoryBudgets,
    lastMonth: months.length > 1 ? spendingOf(months[1], oneTime) : undefined }, today);
  $("report-insights").replaceChildren(...(found.length ? found.map((i) => el("li", "", INSIGHTS[i.type]({
    name: categoryName(i.id), amount: formatMoney(i.amount), percent: `${i.percent}%` })))
    : [el("li", "muted", t("עוד אין מספיק נתונים לתובנות. אחרי שתוסיפו הוצאות או חיסכון הן יופיעו כאן."))]));
}

/** Each recorded month: income, fixed expenses, one-time expenses and their sum. A month that is over can be corrected. */
function renderHistory(months, thisMonth, correct) {
  $("report-history-empty").hidden = months.length > 0;
  // Which months were open stays as it was when the report is drawn again.
  const open = new Set([...$("report-history").querySelectorAll("details[open]")].map((d) => d.dataset.month));
  $("report-history").replaceChildren(...months.map((m) => {
    const details = el("details", "", el("summary", "", t("ההוצאות הקבועות של החודש")),
      el("ul", "expenses", ...(m.expenses.length ? m.expenses.map((e) => el("li", "", categoryTile(e.category),
        el("span", "name", e.name, el("small", "", categoryName(e.category))), money(e.amount)))
        : [el("li", "muted", t("לא נמצאו הוצאות."))])));
    details.dataset.month = m.month;
    details.open = open.has(m.month);
    const fix = el("button", "secondary report-hint", t("תיקון הנתונים"));
    fix.type = "button";
    fix.setAttribute("aria-label", t("תיקון הנתונים של {month}", { month: longMonth(m.from) }));
    fix.addEventListener("click", () => correct(m, longMonth(m.from)));
    return el("li", "", el("h3", "", longMonth(m.from)),
      ...(m.recorded ? [] : [el("p", "muted", t("לא נרשם שינוי בחודש הזה, לכן מוצגים הנתונים מהעדכון האחרון לפניו."))]),
      el("dl", "", ...pairs([[t("הכנסות"), money(m.income)], [t("הוצאות קבועות"), money(m.fixed)],
        [t("הוצאות חד-פעמיות"), money(m.once)], [t("סך ההוצאות"), money(m.spent)]])),
      details, ...(m.month < thisMonth ? [fix] : []));
  }));
}
export function setUpReports(getState, today, saveMonth) {
  let shown = null; // what the report holds now, for the files
  const correct = setUpMonthEditor(() => getState().gifts, saveMonth);

  const period = () => {
    const kind = $("report-period").value;
    if (kind === "month") {
      const chosen = $("report-chosen-month").value;
      return { kind, ...periodRange("month", chosen ? `${chosen}-01` : today()) };
    }
    if (kind !== "custom") return { kind, ...periodRange(kind, today()) };
    return { kind, from: $("report-from").value, to: $("report-to").value };
  };
  const amountIn = (id) => ($(id).value.trim() ? parseAmount($(id).value.trim()) : null);

  function render() {
    // Hidden categories stay here, so older expenses can still be found.
    const chosen = $("report-category").value;
    $("report-category").replaceChildren(new Option(t("כל הקטגוריות"), ""), ...CATEGORIES.map(([id, label]) => new Option(label, id)));
    $("report-category").value = chosen;
    const { income, expenses, gifts: oneTime, contributions, plan, history = [], incomes = [] } = getState();
    const all = monthHistory(history, oneTime, today(), 120, incomes), months = all.slice(0, 12);
    const thisMonth = today().slice(0, 7);
    renderHistory(months, thisMonth, correct);
    monthOptions($("report-chosen-month"), months.length ? months : [{ month: thisMonth, ...periodRange("month", today()) }], thisMonth);
    const compared = renderCategoryComparison(months, oneTime, today());
    renderTrends(getState(), months, today());
    const range = period(), { kind, from, to } = range;
    const isMonth = kind === "month";
    $("report-custom").hidden = kind !== "custom";
    $("report-which").hidden = !isMonth;
    const valid = Boolean(from && to && from <= to);
    $("report-error").textContent = valid ? "" : t("צריך לבחור תאריך התחלה ותאריך סיום, בסדר הזה.");
    $("report-body").hidden = !valid;
    $("report-pdf").disabled = $("report-excel").disabled = !valid;
    if (!valid) return;

    const isCurrent = isMonth && from === periodRange("month", today()).from;
    const record = isMonth && !isCurrent ? all.find((m) => m.from === from) : null; // a month that is over
    const once = inRange(oneTime, range), saved = inRange(contributions, range);
    const items = periodItems(kind, range, { expenses, oneTime }, all, today());
    shown = { from, to, items, saved, months, compared, summary: null };
    $("report-range").textContent = `${showDate(from)} – ${showDate(to)}`;
    $("report-note").textContent = isCurrent ? t("כולל ההוצאות החודשיות וההוצאות החד-פעמיות של החודש.")
      : record ? t("כולל ההוצאות הקבועות כפי שנשמרו לאותו חודש, וההוצאות החד-פעמיות שלו.")
      : kind === "year" && items.some((e) => e.month) ? t("כולל את ההוצאות החד-פעמיות, ואת ההוצאות הקבועות של החודשים שנשמרו בהיסטוריה.")
      : t("כולל רק הוצאות חד-פעמיות עם תאריך. להוצאות החודשיות אין תאריך, ולכן הן מופיעות בדוח של החודש.");

    $("report-totals").replaceChildren(...pairs([[t("הוצאות בתקופה"), money(total(items))], [t("חיסכון שנרשם בתקופה"), money(total(saved))]]));
    const before = previousRange(kind === "custom" ? "days" : kind, range);
    const previous = isMonth ? all.find((m) => m.from === before.from) : null;
    const monthIncome = record ? record.income : income + earnedInMonth(incomes, today());
    $("report-compare").replaceChildren(
      comparison(t("הוצאות חד-פעמיות"), once, inRange(oneTime, before)),
      comparison(t("חיסכון"), saved, inRange(contributions, before)),
      // Income and everything spent can be compared once the month before has a record.
      ...(!isMonth ? [] : previous
        ? [comparison(t("הכנסות"), [{ amount: monthIncome }], [{ amount: previous.income }]),
          comparison(t("סך ההוצאות"), items, [{ amount: previous.spent }])]
        : [el("p", "muted", t("עוד אין היסטוריה של החודש הקודם להשוואת ההכנסות וסך ההוצאות."))]),
      ...(to > today() ? [el("p", "muted", t("התקופה הנוכחית עוד לא הסתיימה."))] : []));

    $("report-month").hidden = !isCurrent && !record;
    if (isCurrent || record) {
      const fixed = record ? record.expenses : expenses;
      const s = monthSummary({ income: monthIncome, expenses: fixed, oneTime, contributions, plan: record ? null : plan }, from);
      shown.summary = { income: s.income, left: s.left, planned: record ? null : s.planned };
      $("report-summary").replaceChildren(...pairs([[t("הכנסות"), money(s.income)], [t("הוצאות"), money(s.spent)],
        [t("חיסכון בפועל"), money(s.saved)],
        // The history does not keep plans, so a past month has no planned saving to show.
        [t("חיסכון מתוכנן"), record ? t("אין נתונים") : s.planned === null ? t("אין תוכנית") : money(s.planned)],
        [s.left < 0 ? t("חסר") : t("יתרה"), money(Math.abs(s.left))]]));
      $("report-fixed").replaceChildren(...pairs([
        [t("הוצאות חיוניות"), money(total(fixed.filter((e) => e.kind === "essential")))],
        [t("הוצאות גמישות"), money(total(fixed.filter((e) => e.kind === "flexible")))],
        [t("מתוכן מנויים"), money(total(fixed.filter((e) => e.category === "subscriptions")))]]));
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
        el("span", "name", e.name, el("small", "", `${categoryName(e.category)} · ${e.date ? showDate(e.date) : e.month ? longMonth(e.month + "-01") : t("כל חודש")}`)),
        money(e.amount)))
      : [el("li", "muted", t("לא נמצאו הוצאות."))]));
  }

  /**
   * The chosen period as tables, for both files, so they hold the same amounts. Every expense and saving of the
   * period, whatever the search shows. Goals and the wishlist are as they are now.
   */
  function sheets() {
    const { from, to, items, saved, months, compared, summary } = shown;
    const money = (agorot) => ({ money: agorot });
    const kindName = (e) => (e.kind === "essential" ? t("חיונית") : t("גמישה"));
    const sum = [t("סך הכול")];
    const list = [{ name: t("סיכום"), header: [t("פרט"), t("ערך")], rows: [
      [t("תקופה"), `${showDate(from)} – ${showDate(to)}`],
      [t("הוצאות בתקופה"), money(total(items))], [t("חיסכון שנרשם בתקופה"), money(total(saved))],
      ...(summary ? [[t("הכנסות"), money(summary.income)], [t("חיסכון מתוכנן"), summary.planned === null ? t("אין נתונים") : money(summary.planned)],
        [summary.left < 0 ? t("חסר") : t("יתרה"), money(Math.abs(summary.left))]] : [])] }];
    const groups = byCategory(items);
    if (groups.length) list.push({ name: t("לפי קטגוריה"), header: [t("קטגוריה"), t("סכום")],
      rows: groups.map((g) => [categoryName(g.id), money(g.amount)]) });
    list.push({ name: t("הוצאות"), header: [t("סוג"), t("תאריך"), t("שם ההוצאה"), t("קטגוריה"), t("חיונית או גמישה"), t("סכום")],
      rows: [...items.map((e) => [e.date ? t("חד-פעמית") : t("כל חודש"), e.date ? { date: e.date } : e.month ?? "", e.name,
        categoryName(e.category), kindName(e), money(e.amount)]), [...sum, "", "", "", "", money(total(items))]] });
    if (saved.length) list.push({ name: t("חיסכון"), header: [t("תאריך"), t("יעד"), t("סכום")],
      rows: [...saved.map((s) => [{ date: s.date }, s.goal ?? getState().goal?.name ?? "", money(s.amount)]), [...sum, "", money(total(saved))]] });
    const goals = getState().goalList ?? [];
    if (goals.length) list.push({ name: t("יעדי חיסכון"), header: [t("יעד"), t("סכום היעד"), t("נחסך"), t("עד תאריך"), t("מצב")],
      rows: goals.map((g) => [g.name, money(g.target), money(g.saved), g.deadline ? { date: g.deadline } : "",
        g.saved >= g.target ? t("הושלם") : g.archived ? t("בארכיון") : t("פעיל")]) });
    const wishes = getState().wishlist ?? [];
    if (wishes.length) list.push({ name: t("רשימת המשאלות"), header: [t("מוצר"), t("מחיר")], rows: wishes.map((w) => [w.name, money(w.price)]) });
    const inPeriod = months.filter((m) => m.from >= from && periodRange("month", m.from).to <= to); // whole months only
    if (inPeriod.length) {
      list.push({ name: t("היסטוריה חודשית"), header: [t("חודש"), t("הכנסות"), t("הוצאות קבועות"), t("הוצאות חד-פעמיות"), t("סך ההוצאות")],
        rows: inPeriod.map((m) => [m.month, money(m.income), money(m.fixed), money(m.once), money(m.spent)]) });
      const fixed = inPeriod.flatMap((m) => m.expenses.map((e) => [m.month, e.name, categoryName(e.category), kindName(e), money(e.amount)]));
      if (fixed.length) list.push({ name: t("הוצאות קבועות לפי חודש"),
        header: [t("חודש"), t("שם ההוצאה"), t("קטגוריה"), t("חיונית או גמישה"), t("סכום")], rows: fixed });
    }
    if (compared?.rows.length) list.push({ name: t("השוואת קטגוריות בין חודשים"), header: [t("קטגוריה"), compared.a.month, compared.b.month, t("שינוי")],
      rows: compared.rows.map((row) => [categoryName(row.id), money(row.now), money(row.before), money(row.diff)]) });
    return list;
  }

  function download(bytes, type, extension) {
    const link = el("a");
    link.href = URL.createObjectURL(new Blob([bytes], { type }));
    link.download = `pocketwise-${shown.from}-${shown.to}.${extension}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  const rtl = () => document.documentElement.dir !== "ltr";
  $("report-excel").addEventListener("click", () => download(toXlsx(sheets(), { rtl: rtl() }),
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx"));
  $("report-pdf").addEventListener("click", async () => {
    await document.fonts.ready;
    download(reportPdf(sheets(), { title: t("דוחות"), lines: [$("report-note").textContent], rtl: rtl(),
      printed: t("הופק בתאריך {date}", { date: showDate(today()) }), font: getComputedStyle(document.body).fontFamily,
      show: (v) => (v.date ? showDate(v.date) : formatMoney(v.money)) }), "application/pdf", "pdf");
  });
  // Printing from the browser's own menu still works: css/reports.css lays the page out for it.
  let closed = []; // the history opens for the PDF, and closes again after it
  addEventListener("afterprint", () => { for (const details of closed) details.open = false; });
  addEventListener("beforeprint", () => {
    closed = [...$("report-history").querySelectorAll("details:not([open])")];
    for (const details of closed) details.open = true;
    $("report-printed").textContent = t("הופק בתאריך {date}", { date: showDate(today()) });
  });

  $("report-from").value = periodRange("month", today()).from;
  $("report-to").value = today();
  for (const id of ["report-period", "report-chosen-month", "report-compare-a", "report-compare-b", "report-from", "report-to", "report-text", "report-category", "report-min", "report-max"])
    $(id).addEventListener("input", render);
  return render;
}
