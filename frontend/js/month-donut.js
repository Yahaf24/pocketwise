// The home page donut (D17): how this month's income splits between expenses and what stays free; always 100%.
// The monthly saving for the goal, and what is missing for it, are shown under the chart and not as slices.
// The amounts come from the same calculation as "is it worth buying?" (D16), so saving is never counted twice.

import { t } from "./i18n.js";
import { formatMoney } from "./engine.js";
import { advise } from "./purchase.js";

/**
 * All agorot. `parts` split the income: expenses (at most all of it) and the free rest.
 * `above` is how much the expenses exceed the income. `required` is the monthly saving the goal asks for,
 * `missing` how much of it this month can't cover. `left` is what stays after expenses and saving (may be negative).
 */
export function monthSplit(budget, today) {
  const { income, saving, left } = advise(0, budget, today);
  const required = advise(0, { ...budget, savedThisMonth: 0 }, today).saving;
  const spent = income - saving - left; // monthly expenses and this month's one-time ones
  const free = Math.max(income - spent, 0);
  const spentPercent = income ? Math.min(Math.round((100 * spent) / income), 100) : 0;
  const parts = [
    { kind: "spent", value: spent, percent: spentPercent, ring: income ? (100 * (income - free)) / income : 0 },
    { kind: "spare", value: free, percent: income ? 100 - spentPercent : 0, ring: income ? (100 * free) / income : 0 },
  ];
  const missing = Math.max(required - Math.max(free, budget.savedThisMonth ?? 0), 0);
  return { income, parts, saving, left, required, missing, above: Math.max(spent - income, 0) };
}

const LABELS = { spent: t("הוצאות"), spare: t("יתרה פנויה") };
const GAP = 0.8; // the white space between parts, in percent of the ring

/** What to say when the month doesn't fit, or "" when it does. Saving isn't blamed for expenses above the income. */
export function shortfall({ above, missing }) {
  if (above) return t("ההוצאות גבוהות מההכנסה ב-{amount}. בואו נבדוק יחד את האפשרויות.", { amount: formatMoney(above) });
  if (missing) return t("כדי לחסוך ליעד החודש צריך עוד {amount}. בואו נבדוק יחד את האפשרויות.", { amount: formatMoney(missing) });
  return "";
}

function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

function svg(tag, attributes) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

function money(agorot) {
  const node = el("bdi", "", formatMoney(agorot));
  node.dir = "ltr";
  return node;
}

export function renderMonthDonut(box, budget, today) {
  const split = monthSplit(budget, today), { income, parts, required, missing, above } = split;
  if (!income) {
    const link = el("a", "button secondary", t("הוספת הכנסה"));
    link.href = "#budget";
    box.replaceChildren(el("p", "muted", t("כדי לראות את התרשים, הוסיפו את ההכנסה החודשית.")), link);
    return;
  }

  const ring = svg("svg", { viewBox: "0 0 100 100", "aria-hidden": "true" });
  ring.append(svg("circle", { cx: 50, cy: 50, r: 40, class: "ring-empty" }));
  const shown = parts.filter((p) => p.ring > 0);
  let start = 0;
  for (const { kind, value, ring: size } of shown) {
    const length = Math.max(size - (shown.length > 1 ? GAP : 0), 0.4);
    const slice = svg("circle", { cx: 50, cy: 50, r: 40, class: kind, pathLength: 100,
      "stroke-dasharray": `${length} ${100 - length}`, "stroke-dashoffset": -start, transform: "rotate(-90 50 50)" });
    const hint = svg("title", {});
    hint.textContent = `${LABELS[kind]}: ${formatMoney(value)}`;
    slice.append(hint);
    ring.append(slice);
    start += size;
  }

  // Expenses above the income: an amber arc marks the part that the income doesn't cover.
  if (above) {
    const length = (100 * above) / (income + above);
    ring.append(svg("circle", { cx: 50, cy: 50, r: 48.5, class: "over-arc", pathLength: 100,
      "stroke-dasharray": `${length} ${100 - length}`, "stroke-dashoffset": length - 100, transform: "rotate(-90 50 50)" }));
  }
  const row = (kind, label, value, percent) =>
    el("li", kind, el("span", "name", label), el("strong", "", money(value)), el("span", "muted", percent));
  const legend = el("ul", "donut-legend", ...parts.map((p) => row(p.kind, LABELS[p.kind], p.value, `${p.percent}%`)));
  const chart = el("div", "donut", ring, el("div", "donut-center", el("strong", "", money(income)), el("span", "muted", t("הכנסות"))));
  const lines = [el("div", "donut-row", chart, legend)];
  if (required) {
    lines.push(el("ul", "donut-legend donut-goal", row("saving", t("חיסכון חודשי נדרש ליעד"), required, ""),
      row(missing ? "over" : "saving", t("חסר בחודש להגעה ליעד"), missing, "")));
  }
  const message = shortfall(split);
  if (message) lines.push(el("p", "donut-over", message));
  box.replaceChildren(...lines);
}
