// The home page donut (D17): where this month's income goes — expenses, saving for the goal, and what stays free.
// The amounts come from the same calculation as "is it worth buying?" (D16), so saving is never counted twice.

import { t } from "./i18n.js";
import { formatMoney } from "./engine.js";
import { advise } from "./purchase.js";

/**
 * All agorot. `over` is how much expenses + saving exceed the income (0 when they fit).
 * Each part has its share of the income in percent, and its share of the ring (which is full when over).
 */
export function monthSplit(budget, today) {
  const advice = advise(0, budget, today), { income, saving, left } = advice;
  const spent = advice.spent + (budget.spentOnce ?? 0); // monthly expenses and this month's one-time ones
  const whole = Math.max(income, spent + saving);
  const share = (value, of) => (of ? (100 * value) / of : 0);
  const parts = [["spent", spent], ["saving", saving], ["spare", Math.max(left, 0)]]
    .map(([kind, value]) => ({ kind, value, percent: Math.round(share(value, income)), ring: share(value, whole) }));
  return { income, over: Math.max(-left, 0), parts };
}

const LABELS = { spent: t("הוצאות"), saving: t("חיסכון ליעד"), spare: t("יתרה פנויה"),
  spareAfter: t("יתרה אחרי חיסכון") };
const GAP = 0.8; // the white space between parts, in percent of the ring

/** What to say when the month doesn't fit. Saving is named only when the income covers the expenses themselves. */
export function shortfall({ income, over, parts }) {
  const spent = parts.find((p) => p.kind === "spent").value;
  return spent <= income
    ? { label: t("עוד נדרש לחיסכון ליעד"), text: t("כדי לחסוך ליעד החודש צריך עוד {amount}. בואו נבדוק יחד את האפשרויות.", { amount: formatMoney(over) }) }
    : { label: t("עוד נדרש החודש"), text: t("כדי לכסות את הכול החודש צריך עוד {amount}. בואו נבדוק יחד את האפשרויות.", { amount: formatMoney(over) }) };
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
  const split = monthSplit(budget, today), { income, over, parts } = split;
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

  // When expenses and saving don't fit, an amber arc marks the part above the income, and the last row says how much more is needed.
  if (over) {
    const length = (100 * over) / (income + over);
    ring.append(svg("circle", { cx: 50, cy: 50, r: 48.5, class: "over-arc", pathLength: 100,
      "stroke-dasharray": `${length} ${100 - length}`, "stroke-dashoffset": length - 100, transform: "rotate(-90 50 50)" }));
  }
  const saving = parts.find((p) => p.kind === "saving").value;
  const rows = parts.map((part) => {
    if (part.kind !== "spare") return { ...part, label: LABELS[part.kind] };
    if (!over) return { ...part, label: saving ? LABELS.spareAfter : LABELS.spare };
    return { kind: "over", value: over, percent: Math.round((100 * over) / income), label: shortfall(split).label };
  });
  const legend = el("ul", "donut-legend", ...rows.map(({ kind, value, percent, label }) =>
    el("li", kind, el("span", "name", label), el("strong", "", money(value)), el("span", "muted", `${percent}%`))));
  const chart = el("div", "donut", ring, el("div", "donut-center", el("strong", "", money(income)), el("span", "muted", t("הכנסות"))));
  const lines = [el("div", "donut-row", chart, legend)];
  if (over) lines.push(el("p", "donut-over", shortfall(split).text));
  box.replaceChildren(...lines);
}
