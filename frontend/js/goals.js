// The screens of several savings goals (D23): a card per goal, the monthly total, suggestions when the month is
// short, completed and archived goals, and the same list on the home page and in the reports.
// Nothing changes a goal until the user saves it (CLAUDE.md rules 3 and 4).

import { locale, t } from "./i18n.js";
import { NEEDS_UPDATED_INFO, formatMoney, parseAmount } from "./engine.js";
import { BUILT_IN } from "./category-chart.js";
import { moneyRain } from "./money-rain.js";
import { celebrate, lightBadge } from "./goal-light.js";
import { goalState, DEFAULT_STYLE, MAIN, allGoals, completedOn, goalsPlan, passedMilestone, percentOf } from "./goals-data.js";
import { spentFromFree } from "./wishlist-data.js";
import { earnedInMonth } from "./storage.js";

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
  new Date(`${iso}T00:00:00Z`).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

function picture(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  use.setAttribute("href", `img/icons.svg#cat-${name}`);
  svg.append(use);
  return svg;
}
function tile({ colour, icon }) {
  const node = el("span", "tile", picture(icon));
  node.style.color = colour;
  node.style.background = `${colour}22`;
  return node;
}
function progress(goal, percent) {
  const bar = el("div", "progress goal-bar", el("span"));
  bar.setAttribute("role", "progressbar");
  bar.setAttribute("aria-label", t("התקדמות ליעד {name}", { name: goal.name }));
  bar.setAttribute("aria-valuemin", "0");
  bar.setAttribute("aria-valuemax", "100");
  bar.setAttribute("aria-valuenow", String(percent));
  bar.firstChild.style.width = `${percent}%`;
  bar.firstChild.style.background = goal.colour;
  return bar;
}
const head = (goal, percent) => el("div", "goal-card-head", tile(goal),
  el("span", "name", el("strong", "", goal.name), el("small", "muted", money(goal.saved), t(" מתוך "), money(goal.target))),
  el("strong", "goal-card-percent", `${percent}%`));

function button(text, className, action, label) {
  const node = el("button", className, text);
  node.type = "button";
  if (label) node.setAttribute("aria-label", label);
  node.addEventListener("click", () => action(node));
  return node;
}

const CHEERS = {
  25: (name) => t("רבע מהדרך אל {name}. התחלה מצוינת!", { name }),
  50: (name) => t("חצי מהדרך אל {name}. ממשיכים יפה!", { name }),
  75: (name) => t("שלושה רבעים מהדרך אל {name}. עוד קצת!", { name }),
  100: (name) => t("הגעתם ליעד {name}. כל הכבוד! 🎉", { name }),
};

/** A cheer for passing 25/50/75/100 percent of a goal, or null. */
export function cheer(goalBefore, savedAfter) {
  const milestone = passedMilestone(percentOf(goalBefore.saved, goalBefore.target), percentOf(savedAfter, goalBefore.target));
  if (!milestone) return null;
  // A reached goal gets the full celebration instead: from the goal light, or from the list of goals.
  if (milestone !== 100) moneyRain({ pieces: 20 });
  return CHEERS[milestone](goalBefore.name);
}

/**
 * `store()` is where to save, `save` and `confirmChange` come from plan.js, `openSaving(goal)` opens the savings
 * window and `editMain(changes)` fills the form of the main goal. Returns render(), to call after every load.
 */
export function setUpGoals({ getState, today, store, save, confirmChange, openSaving, editMain }) {
  let editing = null; // the goal open in the window
  const reached = new Map(); // goal id -> was it reached when last drawn, during this visit

  const current = () => {
    const state = getState(), goals = allGoals(state);
    const planMonthly = state.onPlan ? state.plan.monthly : null;
    return { goals, plan: goalsPlan(goals, state.income, state.expenses, today(), planMonthly) };
  };

  function openGoal(goal, changes = {}) {
    editing = goal ?? { id: crypto.randomUUID(), name: "", target: "", initialSaved: 0, deadline: "",
      priority: allGoals(getState()).length, archived: false, ...DEFAULT_STYLE, ...changes };
    const shown = { ...editing, ...changes }, styleOnly = editing.id === MAIN;
    $("goals-dialog-title").textContent = styleOnly ? t("צבע ואייקון ליעד {name}", { name: editing.name })
      : goal ? t("עריכת היעד") : t("יעד חדש");
    $("goals-fields").hidden = styleOnly;
    $("extra-name").value = shown.name;
    $("extra-target").value = shown.target ? shown.target / 100 : "";
    $("extra-saved").value = shown.initialSaved / 100;
    $("extra-deadline").value = shown.deadline;
    $("extra-colour").value = shown.colour;
    $("goals-form").elements.goalIcon.value = shown.icon;
    $("goals-status").textContent = "";
    $("goals-dialog").showModal();
  }

  $("new-goal").addEventListener("click", () => (getState().goal ? openGoal(null) : editMain({})));
  $("goals-cancel").addEventListener("click", () => $("goals-dialog").close());
  for (const [id, label] of BUILT_IN) {
    const choice = el("input");
    Object.assign(choice, { type: "radio", name: "goalIcon", value: id });
    choice.setAttribute("aria-label", t("אייקון: {name}", { name: label }));
    $("goals-icons").append(el("label", "", choice, el("span", "tile", picture(id))));
  }
  $("goals-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const style = { colour: $("extra-colour").value, icon: $("goals-form").elements.goalIcon.value };
    let action = () => store().saveGoalStyle(style);
    if (editing.id !== MAIN) {
      const name = $("extra-name").value.trim(), target = parseAmount($("extra-target").value);
      const initialSaved = parseAmount($("extra-saved").value.trim() || "0"), deadline = $("extra-deadline").value;
      const problem = !name ? t("צריך לתת שם ליעד.") : !target || initialSaved === null ? t("צריך למלא סכום, למשל 1200 או 49.90.")
        : !deadline || (deadline !== editing.deadline && deadline <= today()) ? t("צריך לבחור תאריך עתידי.") : "";
      $("goals-status").textContent = problem;
      if (problem) return;
      const { id, priority, archived } = editing;
      action = () => store().saveGoal({ id, priority, archived, name, target, initialSaved, deadline, ...style });
    }
    if (await save($("goals-form").querySelector("[type=submit]"), action, t("היעד נשמר."), (text) => { $("goals-status").textContent = text; }))
      $("goals-dialog").close();
  });

  async function archive(node, goal) {
    const question = goal.id === MAIN
      ? [t("היעד והחיסכון שלו יישמרו בארכיון. התוכנית שאישרתם וההצעות שדחיתם לא יישמרו.")]
      : [t("היעד והחיסכון שלו יישמרו בארכיון, ואפשר להחזיר אותם.")];
    if (!await confirmChange(t("להעביר את {name} לארכיון?", { name: goal.name }), t("כן, להעביר"), question)) return;
    const done = await save(node, () => (goal.id === MAIN ? store().archiveMainGoal(crypto.randomUUID())
      : store().saveGoal({ ...goal, archived: true })), t("היעד עבר לארכיון."));
    if (done && goal.id === MAIN) $("goal-form").reset(); // or saving the form would bring it back
  }

  function move(node, rows, index, step) {
    const order = rows.map((row) => row.goal.id);
    [order[index], order[index + step]] = [order[index + step], order[index]];
    save(node, () => store().orderGoals(order), t("סדר העדיפויות עודכן."));
  }

  /** What could make a short goal fit. The buttons only fill the window or the form; saving is the user's step. */
  function suggestions(row) {
    const a = row.suggestions, goal = row.goal;
    if (!row.short || !a) return [];
    const change = (changes) => (goal.id === MAIN ? editMain(changes) : openGoal(goal, changes));
    const items = [];
    if (a.alt_a?.available) items.push(el("li", "",
      t("יותר זמן: עד {date}, {amount} בחודש.", { date: showDate(a.alt_a.deadline), amount: formatMoney(a.alt_a.required_monthly) }),
      button(t("לעדכן את התאריך"), "secondary", () => change({ deadline: a.alt_a.deadline }))));
    if (a.alt_b?.available && a.alt_b.target > 0) items.push(el("li", "",
      t("סכום אחר: {amount} עד אותו תאריך.", { amount: formatMoney(a.alt_b.target) }),
      button(t("לעדכן את הסכום"), "secondary", () => change({ target: a.alt_b.target }))));
    if (a.alt_c?.available) items.push(el("li", "",
      t("לפנות עוד {amount} בחודש מההוצאות הגמישות.", { amount: formatMoney(a.alt_c.reduction_needed) })));
    items.push(el("li", "", t("אפשר גם לשנות את סדר העדיפויות, כך שהכסף יגיע קודם ליעד הזה.")));
    return [el("p", "notice", t("בסדר העדיפויות הנוכחי חסרים {amount} בחודש ליעד הזה.", { amount: formatMoney(row.short) })),
      el("ul", "goal-suggestions", ...items)];
  }

  function savingsList(goal) {
    const rows = [...goal.contributions].sort((a, b) => b.date.localeCompare(a.date)).map((c) => el("li", "",
      el("span", "name", showDate(c.date)), money(c.amount),
      button("×", "edit", async (node) => {
        if (await confirmChange(t("להסיר את החיסכון?"), t("כן, להסיר"), [money(c.amount), t(" מ-{date} יירדו מהסכום שנחסך.", { date: showDate(c.date) })]))
          save(node, () => store().removeGoalSaving(goal.id, c.id), t("החיסכון הוסר."));
      }, t("הסרת החיסכון מ-{date}, {amount}", { date: showDate(c.date), amount: formatMoney(c.amount) }))));
    if (goal.initialSaved) rows.push(el("li", "", el("span", "name", t("סכום התחלתי")), money(goal.initialSaved)));
    return el("details", "", el("summary", "", t("החיסכון שנרשם ליעד")),
      el("ul", "expenses", ...(rows.length ? rows : [el("li", "muted", t("עוד אין חיסכון רשום. גם סכום קטן הוא התחלה."))])));
  }

  function card(row, index, rows) {
    const { goal, percent } = row;
    const node = el("li", "card goal-card", head(goal, percent), progress(goal, percent),
      el("p", "muted", t("עדיפות {n}", { n: index + 1 }), " · ", t("עד {date}", { date: showDate(goal.deadline) })),
      lightBadge(goalState(row)));
    node.style.borderTopColor = goal.colour;
    if (percent === 100) node.append(el("p", "", t("הושלם. כל הכבוד! 🎉")));
    else if (row.status === NEEDS_UPDATED_INFO)
      node.append(el("p", "notice", t("נשאר פחות מחודש עד התאריך. אפשר לעדכן את התאריך כדי לחשב חיסכון חודשי.")));
    else node.append(el("p", "", t("לחסוך בחודש: "), el("strong", "", money(row.need))), ...suggestions(row));
    const up = button("↑", "secondary", (b) => move(b, rows, index, -1), t("להעלות את {name} בעדיפות", { name: goal.name }));
    const down = button("↓", "secondary", (b) => move(b, rows, index, 1), t("להוריד את {name} בעדיפות", { name: goal.name }));
    up.disabled = index === 0;
    down.disabled = index === rows.length - 1;
    node.append(el("div", "buttons goal-actions",
      button(t("הוספת חיסכון"), "primary", () => openSaving(goal)),
      button(t("עריכה"), "secondary", () => (goal.id === MAIN ? editMain({}) : openGoal(goal)), t("עריכת היעד {name}", { name: goal.name })),
      ...(goal.id === MAIN ? [button(t("צבע ואייקון"), "secondary", () => openGoal(goal))] : []),
      button(t("לארכיון"), "secondary", (b) => archive(b, goal), t("להעביר את {name} לארכיון?", { name: goal.name })),
      up, down));
    if (goal.id !== MAIN) node.append(savingsList(goal)); // the main goal's savings have their own card above
    return node;
  }

  function render() {
    const { goals, plan } = current();
    const { rows } = plan;
    // The goals are judged by the monthly amounts; a one-time expense changes this month only, so it is said apart.
    const once = spentFromFree(getState().gifts, goals, today()), free = plan.balance + earnedInMonth(getState().incomes, today()) - once;
    $("goals-total").hidden = !rows.length;
    $("goals-total").replaceChildren(
      el("p", "", t("סך החיסכון החודשי הנדרש לכל היעדים: "), el("strong", "", money(plan.need))),
      el("p", "", t("פנוי בחודש לפני חיסכון: "), el("strong", "", money(plan.balance))),
      el("p", plan.fits ? "goals-fit" : "notice", plan.fits
        ? t("התקציב מאפשר את כל היעדים במקביל, ויישארו {amount}.", { amount: formatMoney(plan.free) })
        : t("כדי להגיע לכל היעדים במקביל חסרים {amount} בחודש. בכרטיסים יש אפשרויות.", { amount: formatMoney(plan.short) })),
      ...(once ? [el("p", "muted", free >= 0
        ? t("החודש יש גם הוצאות חד-פעמיות של {once}, ולכן לפני חיסכון פנוי החודש {free}.", { once: formatMoney(once), free: formatMoney(free) })
        : t("החודש, עם ההוצאות החד-פעמיות, ההוצאות גבוהות מההכנסה ב-{amount}.", { amount: formatMoney(-free) }))] : []));
    // Celebrate the moment another goal is reached, not on every visit. The main goal's light does its own.
    const newly = rows.filter(({ goal }) => goal.id !== MAIN && reached.get(goal.id) === false && goal.saved >= goal.target);
    for (const { goal } of rows) reached.set(goal.id, goal.saved >= goal.target);
    if (newly.length) celebrate();
    // Drawn again after every save, so what was open stays open.
    const open = new Set([...$("goals-list").querySelectorAll("li[data-id] details[open]")].map((d) => d.closest("li[data-id]").dataset.id));
    $("goals-list").replaceChildren(...rows.map((row, i) => {
      const node = card(row, i, rows);
      node.dataset.id = row.goal.id;
      if (open.has(row.goal.id)) node.querySelector("details").open = true;
      return node;
    }));

    const done = goals.filter((g) => g.saved >= g.target);
    $("goals-done-box").hidden = !done.length;
    $("goals-done").replaceChildren(...done.map((g) => {
      const day = completedOn(g);
      return el("li", "", tile(g), el("span", "name", g.name,
        el("small", "", day ? t("הושלם ב-{date}", { date: showDate(day) }) : t("הושלם"))), money(g.target));
    }));
    const archived = goals.filter((g) => g.archived);
    $("goals-archive-box").hidden = !archived.length;
    $("goals-archive").replaceChildren(...archived.map((g) => el("li", "", tile(g),
      el("span", "name", g.name, el("small", "", money(g.saved), t(" מתוך "), money(g.target))),
      button(t("להחזיר"), "secondary", (node) => save(node, () => store().saveGoal({ ...g, archived: false }), t("היעד חזר לרשימה.")),
        t("להחזיר את {name}", { name: g.name })))));

    // The home page: the active goals, when there is more than the single goal it already shows.
    const several = rows.some((row) => row.goal.id !== MAIN);
    $("home-goals").hidden = !several;
    $("home-goals-list").replaceChildren(...rows.map(({ goal, percent }) => el("li", "", head(goal, percent), progress(goal, percent))));

    const month = today().slice(0, 7);
    $("report-goals-card").hidden = !goals.length;
    $("report-goals").replaceChildren(...goals.map((g) => {
      const percent = percentOf(g.saved, g.target);
      const thisMonth = g.contributions.filter((c) => c.date.startsWith(month)).reduce((sum, c) => sum + c.amount, 0);
      return el("li", "", head(g, percent), progress(g, percent),
        el("p", "muted", t("נחסך החודש: "), money(thisMonth), ...(g.archived ? [" · ", t("בארכיון")] : [])));
    }));
  }
  render.open = openGoal; // the wishlist opens a new goal with the product already filled in
  render.open = openGoal; // the wishlist opens a new goal with the product already filled in
  return render;
}
