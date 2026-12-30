// The "What if?" screen (D29). It only reads the loaded budget: there is nothing here that saves.

import { formatMoney, parseAmount } from "./engine.js";
import { MAIN, allGoals } from "./goals-data.js";
import { lightBadge } from "./goal-light.js";
import { locale, t } from "./i18n.js";
import { simulate } from "./simulator-data.js";

const $ = (id) => document.getElementById(id);
const AMOUNT_HELP = t("צריך למלא סכום, למשל 1200 או 49.90.");

function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

function money(agorot) {
  const node = el("bdi", "", `${agorot < 0 ? "-" : ""}${formatMoney(Math.abs(agorot))}`);
  node.dir = "ltr";
  return node;
}

const monthsText = (n) => (n === null ? t("אי אפשר לחשב") : n === 0 ? t("הושג") : n === 1 ? t("חודש אחד") : t("{n} חודשים", { n }));
const monthName = (date) => new Date(`${date}T00:00:00`).toLocaleDateString(locale, { month: "long", year: "numeric" });

/** One measure, now and after, each with a bar on the same scale. */
function compare(title, now, after, show) {
  const top = Math.max(Math.abs(now ?? 0), Math.abs(after ?? 0), 1);
  const line = (className, label, value) => {
    const bar = el("span", "sim-bar", el("span"));
    bar.firstChild.style.width = `${(100 * Math.max(value ?? 0, 0)) / top}%`;
    return el("div", `sim-line ${className}`, el("span", "sim-when", label), bar, el("strong", "", show(value)));
  };
  return el("section", "card", el("h2", "", title), line("now", t("עכשיו"), now), line("after", t("אחרי השינוי"), after));
}

/** `getState` is the loaded budget and `today` the local date. Returns render(), to call after every load. */
export function setUpSimulator({ getState, today }) {
  const form = $("sim-form");
  let shownExpenses = "";

  function fields() {
    const state = getState(), goals = allGoals(state).filter((g) => !g.archived);
    const flexible = state.expenses.filter((e) => e.kind === "flexible");
    // Drawn again only when the list changes, so what was typed stays.
    const signature = JSON.stringify(flexible.map((e) => [e.id, e.name, e.amount]));
    if (signature !== shownExpenses) {
      shownExpenses = signature;
      $("sim-cuts").replaceChildren(...flexible.map((e) => {
        const input = el("input");
        Object.assign(input, { inputMode: "decimal", dir: "ltr", autocomplete: "off", placeholder: "0" });
        input.dataset.id = e.id;
        const label = el("label", "", el("span", "", t("להפחית ב{name} (היום {amount})", { name: e.name, amount: formatMoney(e.amount) })), input);
        return label;
      }));
      $("sim-no-cuts").hidden = flexible.length > 0;
    }
    const chosen = $("sim-goal").value;
    $("sim-goal").replaceChildren(...goals.map((g) => new Option(g.name, g.id)));
    $("sim-goal").value = goals.some((g) => g.id === chosen) ? chosen : goals.some((g) => g.id === MAIN) ? MAIN : goals[0]?.id ?? "";
    $("sim-goal-field").hidden = !goals.length;
  }

  function render() {
    const state = getState();
    fields();
    let bad = false;
    const read = (input) => {
      const text = input.value.trim(), value = text ? parseAmount(text) : 0;
      bad ||= value === null;
      return value ?? 0;
    };
    const cuts = Object.fromEntries([...$("sim-cuts").querySelectorAll("input")].map((i) => [i.dataset.id, read(i)]));
    const incomeChange = read($("sim-income")) * ($("sim-direction").value === "down" ? -1 : 1);
    const purchase = read($("sim-purchase"));
    $("sim-error").textContent = bad ? AMOUNT_HELP : "";

    const goals = allGoals(state);
    const goalId = $("sim-goal").value || MAIN;
    const { now, after, earlier } = simulate({ income: state.income, expenses: state.expenses, goals, goalId,
      planMonthly: state.onPlan ? state.plan.monthly : null }, { incomeChange, cuts, purchase }, today());

    const cards = [compare(t("פנוי בכל חודש"), now.free, after.free, money)];
    const goal = goals.find((g) => g.id === goalId && !g.archived);
    $("sim-summary").replaceChildren();
    if (goal) {
      cards.push(compare(t("חודשים עד היעד {name}", { name: goal.name }), now.months, after.months, monthsText));
      const status = (picture, label) => el("div", "sim-status", el("span", "sim-when", label), lightBadge(picture.state),
        el("span", "muted", picture.date ? t("צפוי ב{date}", { date: monthName(picture.date) }) : ""));
      cards.push(el("section", "card", el("h2", "", t("מצב היעד")), status(now, t("עכשיו")), status(after, t("אחרי השינוי"))));
      const message = earlier === null ? (after.months === null ? t("אחרי השינוי לא נשאר כסף פנוי ליעד הזה.") : t("אחרי השינוי אפשר יהיה להתקדם ליעד."))
        : earlier > 0 ? t("אפשר להקדים את ההגעה ליעד ב: {months}.", { months: monthsText(earlier) })
        : earlier < 0 ? t("ההגעה ליעד תידחה ב: {months}.", { months: monthsText(-earlier) })
        : t("מועד ההגעה ליעד לא משתנה.");
      $("sim-summary").append(el("p", "sim-result", message));
    } else {
      $("sim-summary").append(el("p", "muted", t("כדי לראות השפעה על יעד, הגדירו יעד חיסכון.")));
    }
    if (purchase) $("sim-summary").append(el("p", "", t("הרכישה: {amount}. ההנחה היא שהכסף הזה לא ייכנס לחיסכון ליעד.", { amount: formatMoney(purchase) })));
    $("sim-results").replaceChildren(...cards);
  }

  form.addEventListener("input", render);
  form.addEventListener("submit", (event) => event.preventDefault());
  form.addEventListener("reset", () => setTimeout(render));
  return render;
}
