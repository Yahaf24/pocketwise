// Correcting a month that is over (D22). Only that month changes: the current budget and the other months stay.

import { t } from "./i18n.js";
import { parseAmount } from "./engine.js";
import { CATEGORIES } from "./category-chart.js";

const $ = (id) => document.getElementById(id);
const text = (agorot) => String(agorot / 100);

function field(label, control) {
  const node = document.createElement("label");
  node.append(label, control);
  return node;
}
function input(name, value, attributes = {}) {
  const node = document.createElement("input");
  Object.assign(node, { name, value, autocomplete: "off", ...attributes });
  return node;
}
function select(name, options, value) {
  const node = document.createElement("select");
  node.name = name;
  node.append(...options.map(([id, label]) => new Option(label, id)));
  node.value = value;
  return node;
}

/** Returns open(month, title). `save(record, button, showError)` stores it and resolves to true when it worked. */
export function setUpMonthEditor(oneTimeExpenses, save) {
  let editing = null; // { month, removed: ids of one-time expenses taken off }

  function row(expense, once) {
    const node = document.createElement("fieldset");
    const legend = document.createElement("legend");
    legend.textContent = once ? t("הוצאה חד-פעמית מיום {date}", { date: expense.date }) : t("הוצאה קבועה");
    const remove = document.createElement("button");
    Object.assign(remove, { type: "button", className: "secondary", textContent: t("להוריד מהחודש הזה") });
    remove.addEventListener("click", () => {
      if (once) editing.removed.push(expense.id);
      node.remove();
      $("month-add").focus();
    });
    const amount = input("amount", expense.amount === undefined ? "" : text(expense.amount), { inputMode: "decimal", dir: "ltr" });
    const category = expense.category ?? "other";
    node.append(legend, field(t("שם ההוצאה"), input("name", expense.name ?? "", { maxLength: 60 })), field(t("סכום"), amount),
      field(t("קטגוריה"), select("category",
        CATEGORIES.filter(([id, , , , hidden]) => !hidden || id === category).map(([id, label]) => [id, label]), category)),
      field(t("חיונית או גמישה"), select("kind", [["essential", t("חיונית")], ["flexible", t("גמישה")]], expense.kind ?? "flexible")),
      remove);
    if (once) Object.assign(node.dataset, { id: expense.id, date: expense.date });
    return node;
  }

  $("month-add").addEventListener("click", () => {
    const added = row({}, false);
    $("month-rows").append(added);
    added.querySelector("input").focus();
  });
  $("month-cancel").addEventListener("click", () => $("month-dialog").close());
  $("month-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const income = parseAmount($("month-income").value.trim() || "0");
    const record = { month: editing.month, income, expenses: [], oneTime: [], removed: editing.removed };
    let problem = income === null;
    for (const node of $("month-rows").children) {
      const value = (name) => node.querySelector(`[name="${name}"]`).value.trim();
      const expense = { name: value("name"), amount: parseAmount(value("amount")), category: value("category"), kind: value("kind") };
      const { id, date } = node.dataset;
      problem ||= !expense.name || expense.amount === null || (Boolean(id) && !expense.amount);
      if (id) record.oneTime.push({ id, date, ...expense });
      else record.expenses.push(expense);
    }
    if (problem) {
      $("month-status").textContent = t("בדקו שלכל הוצאה יש שם וסכום תקין.");
      return;
    }
    if (await save(record, event.submitter, (message) => { $("month-status").textContent = message; })) $("month-dialog").close();
  });

  return (month, title) => {
    editing = { month: month.month, removed: [] };
    $("month-title").textContent = t("תיקון הנתונים של {month}", { month: title });
    $("month-status").textContent = "";
    $("month-income").value = text(month.income);
    $("month-rows").replaceChildren(...month.expenses.map((e) => row(e, false)),
      ...oneTimeExpenses().filter((e) => e.date.startsWith(month.month)).map((e) => row(e, true)));
    $("month-dialog").showModal();
  };
}
