// The app (frontend/index.html): home, budget, goal and settings screens in one page. It reads the forms, saves through
// storage.js (this browser for guests, the server for accounts) and shows what engine.js calculates. No amount is calculated here.
// The goal changes only when the user saves the form or confirms an alternative (CLAUDE.md rules 3 and 4).

import { lang, locale, t } from "./i18n.js";
import { getSession } from "./auth.js";
import { ALREADY_ACHIEVED, FEASIBLE, NEEDS_UPDATED_INFO, addMonths, assess, fingerprint, formatMoney, monthlySummary,
  parseAmount, planMonthsLeft, planNeedsReview, reduceExpenses, shouldShowSuggestion, totalContributed } from "./engine.js";
import { BUILT_IN, CATEGORIES, applyCategorySettings, categoryName, categoryRows, categoryTile, renderCategoryChart, sentence }
  from "./category-chart.js";
import { setUpChallenges } from "./challenges.js";
import { setUpGift } from "./gift.js";
import { goalMeter, meterFacts } from "./goal-meter.js";
import { cheer, setUpGoals } from "./goals.js";
import { MAIN, allGoals, goalState, goalsPlan, otherSaving } from "./goals-data.js";
import { renderGoalLight } from "./goal-light.js";
import { monthSplit, renderMonthDonut } from "./month-donut.js";
import { setUpReports } from "./reports.js";
import { monthSpending } from "./reports-data.js";
import { celebrationsEnabled, setCelebrationsEnabled, soundsEnabled, setSoundsEnabled } from "./motion-settings.js";
import { advise } from "./purchase.js";
import { setUpWishlist } from "./wishlist.js";
import { setUpAssistant } from "./assistant.js";
import { setUpSimulator } from "./simulator.js";
import { renderAlerts } from "./alerts.js";
import { spentFromFree } from "./wishlist-data.js";
import { earnedInMonth, createGuestStore, getStore, hasBudget } from "./storage.js";
import { showWelcome } from "./welcome.js";

const $ = (id) => document.getElementById(id);
const AMOUNT_HELP = t("צריך למלא סכום, למשל 1200 או 49.90.");

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const VIEWS = ["home", "budget", "goal", "wishlist", "challenges", "assistant", "reports", "settings", "simulator"];

let store;
let savingId = null; // made when the savings window opens, so a double click is recorded once (D7)
let savingGoal = null; // the goal the savings window is for, when it is not the main one (D23)
let renderGoals = () => {};
let renderWishlist = () => {};
let renderChallenges = () => {};
let renderSimulator = () => {};
let compareAgain = false; // the user asked to see rejected suggestions again (D5)
let guestData; // what is saved in this browser without an account
let copyDeclined = false; // the user said "not now", so don't offer again in this visit
let editing = null; // the expense open in the window, or null when adding a new one
let editingIncome = null, newIncomeId = null;
let state = { income: 0, incomes: [], expenses: [], goal: null, contributions: [], plan: null, rejections: [], categoryBudgets: {}, gifts: [], fingerprint: "" };
let updateGift = () => {};
let renderReports = () => {};
let shownSettings = null; // the category settings the controls were built from
let editingCategory = null; // the category open in its window
let onceId = null; // made when the expense window opens, so a double click is recorded once

/** Today in the user's own time zone. */
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// ---------- small page helpers ----------
/** Text is always added as text, never as HTML, so a name typed by the user can't change the page. */
function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}
function money(agorot) {
  const node = el("bdi", "", formatMoney(agorot));
  node.dir = "ltr"; // so ₪1,234.50 never flips inside Hebrew text (D10)
  return node;
}
function showDate(iso) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}
const months = (n) => (lang === "ar" && n > 10 ? `${n} شهرًا` : n === 1 ? t("חודש אחד") : n === 2 ? t("חודשיים") : t("{n} חודשים", { n: n.toLocaleString(locale) }));

function say(text, kind = "ok") {
  $("status").className = `status ${kind}`;
  $("status").textContent = text;
}

/** Show each field's message and focus the first problem. Returns true when everything is fine. */
function validate(checks) {
  for (const [input, message] of checks) {
    input.setAttribute("aria-invalid", String(Boolean(message)));
    $(`${input.id}-error`).textContent = message;
  }
  const first = checks.find(([, message]) => message);
  first?.[0].focus();
  return !first;
}

function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  use.setAttribute("href", `img/icons.svg#${name}`);
  svg.append(use);
  return svg;
}

/** Show the screen named in the address (index.html#budget). `moved` = the user switched screens. */
function showView(moved) {
  const name = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "home";
  for (const view of VIEWS) $(`view-${view}`).hidden = view !== name;
  $("chat-fab").toggleAttribute("hidden", name === "assistant"); // no need for a way in once there
  for (const link of document.querySelectorAll("nav a")) {
    if (link.hash === `#${name}`) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  if (!moved) return;
  say("");
  scrollTo(0, 0);
  $(`view-${name}`).querySelector("h1").focus({ preventScroll: true });
}

/** Run a save, then reload everything from where it was saved, so the screen shows what is really stored. */
async function save(button, action, done, showError = (text) => say(text, "error")) {
  button.disabled = true;
  try {
    await action();
    await load();
    say(done);
    return true;
  } catch (e) {
    showError(e instanceof RangeError ? t("אחד הפרטים לא תקין. בדקו ונסו שוב.") : e.message || t("השמירה לא הצליחה. נסו שוב."));
    return false;
  } finally {
    button.disabled = false;
  }
}

/** The goal as the engine expects it: saved = starting amount + savings (D7). */
const goalNow = (goal, contributions) =>
  ({ target: goal.target, saved: goal.initialSaved + totalContributed(contributions), deadline: goal.deadline });

/** The budget as it is now, for the donut and for "is it worth buying?". */
const budgetNow = () => ({ income: state.income, earnedOnce: earnedInMonth(state.incomes, today()), expenses: state.expenses, plan: state.plan,
  goal: state.goal && goalNow(state.goal, state.contributions),
  savedThisMonth: totalContributed(state.contributions.filter((c) => c.date.startsWith(today().slice(0, 7)))),
  otherSaving: otherSaving(allGoals(state), state.income, state.expenses, today()) });

/** What the reports show: with several goals, the savings of all of them and what they ask together (D23). */
function reportState() {
  const goals = allGoals(state), goalList = goals;
  if (!goals.some((g) => g.id !== MAIN)) return { ...state, goalList };
  const { need } = goalsPlan(goals, state.income, state.expenses, today(), state.onPlan ? state.plan.monthly : null);
  return { ...state, goalList, plan: need ? { monthly: need } : null,
    contributions: goals.flatMap((g) => g.contributions.map((c) => ({ ...c, goal: g.name }))) };
}

const thisMonth = (items) => items.filter((item) => item.date.startsWith(today().slice(0, 7)));
const giftsThisMonth = () => spentFromFree(state.gifts, allGoals(state), today()); // not what a goal had saved for it (D24)
/** Free money this month after expenses, what was saved and presents already bought. The goal is reached, so no plan. */
const freeNow = () => advise(0, { ...budgetNow(), goal: null, plan: null, spentOnce: giftsThisMonth() }, today()).left;

/** One-time expenses, presents included: dated, so they are not part of the monthly expenses. */
function renderOneTime(gifts) {
  $("one-time").hidden = !gifts.length;
  $("one-time-list").replaceChildren(...[...gifts].reverse().map((gift) => {
    const row = el("li", "", categoryTile(gift.category), el("span", "name", gift.name,
      el("small", "", `${showDate(gift.date)} · ${categoryName(gift.category)}`)), money(gift.amount));
    const remove = el("button", "edit", icon("remove"));
    remove.type = "button";
    remove.setAttribute("aria-label", t("הסרת ההוצאה {name}", { name: gift.name }));
    remove.addEventListener("click", async () => {
      if (await confirmChange(t("להסיר את ההוצאה?"), t("כן, להסיר"), [gift.name, " ", money(gift.amount)]))
        save(remove, () => store.removeGift(gift.id), t("ההוצאה הוסרה."));
    });
    row.append(remove);
    return row;
  }));
}

async function load() {
  const [income, expenses, goal, contributions, plan, rejections, categoryBudgets, gifts, categories, history] = await Promise.all([store.getIncome(), store.listExpenses(),
    store.getGoal(), store.listContributions(), store.getPlan(), store.listRejections(), store.getCategoryBudgets(), store.listGifts(), store.listCategories(), store.listHistory()]);
  const incomes = await store.listIncomes();
  const [{ main: mainStyle, goals: extraGoals }, wishlist] = await Promise.all([store.listGoals(), store.listWishes()]);
  const challenges = await store.listChallenges();
  applyCategorySettings(categories);
  state = { income, incomes, expenses, goal, contributions, plan, rejections, categoryBudgets, gifts, categories, history, mainStyle, extraGoals, wishlist, challenges, fingerprint: goal ? await fingerprint(income, expenses, goalNow(goal, contributions)) : "" };
  guestData = await createGuestStore().exportAll();
  if (JSON.stringify(categories) !== shownSettings) {
    shownSettings = JSON.stringify(categories);
    renderCategoryControls();
  }
  render();
}

// ---------- results ----------
function render() {
  const { income, expenses, goal, contributions, plan } = state;
  const empty = !hasBudget(state);
  renderBrowserData(empty);
  $("welcome").hidden = !empty || !$("copy-offer").hidden;
  $("overview").hidden = empty;

  const s = monthlySummary(income, expenses);
  // With a goal there are two numbers: before saving for it (big) and after (the line under it).
  // They are about this month, so its one-time expenses are taken off too, as the assistant and the purchase check do (D21).
  const monthBudget = { ...budgetNow(), spentOnce: giftsThisMonth() };
  const once = monthBudget.spentOnce, earned = monthBudget.earnedOnce, free = s.balance + earned - once;
  const month = monthSplit(monthBudget, today());
  const { saving, left } = month;
  $("balance-title").textContent = once || earned
    ? free < 0 ? t("כרגע חסר לי החודש") : saving ? t("פנוי לי החודש, לפני חיסכון ליעד") : t("פנוי לי החודש")
    : free < 0 ? t("כרגע חסר לי בכל חודש") : saving ? t("פנוי לי בכל חודש, לפני חיסכון ליעד") : t("פנוי לי בכל חודש");
  $("balance").replaceChildren(money(Math.abs(free)));
  $("balance-once").hidden = !once && !earned;
  $("balance-once").textContent = [earned && t("הכנסות חד-פעמיות החודש: {amount}.", { amount: formatMoney(earned) }),
    once && t("הוצאות חד-פעמיות החודש: {amount}.", { amount: formatMoney(once) })].filter(Boolean).join(" ");
  $("balance-after").hidden = !saving;
  $("balance-after").className = left < 0 ? "after short" : "after";
  $("balance-after").replaceChildren(free < 0 ? t("יחד עם החיסכון ליעד, בסך הכול: ")
    : left < 0 ? t("כדי לחסוך ליעד צריך עוד ") : t("אחרי חיסכון ליעד: נשארים "), money(Math.abs(left)));
  renderMonthDonut($("month-donut"), monthBudget, today());
  $("month-label").textContent = new Date().toLocaleDateString(locale, { month: "long", year: "numeric" });
  $("stat-income").replaceChildren(money(income + earned));
  renderIncomes();
  $("stat-expenses").replaceChildren(money(s.total_expenses + totalContributed(thisMonth(state.gifts)))); // as in the reports
  $("stat-saved").replaceChildren(money(allGoals(state).filter((g) => !g.archived).reduce((sum, g) => sum + g.saved, 0)));
  // Whether the main goal follows its confirmed plan; the list of all goals and the reports use it too.
  const mainNow = goal && plan && goalNow(goal, contributions);
  state.onPlan = Boolean(mainNow) && mainNow.saved < mainNow.target
    && !planNeedsReview(plan, assess(income, expenses, mainNow, today()), mainNow, today());
  $("qa-goal-text").textContent = goal ? t("עריכת היעד") : t("הגדרת יעד");
  $("summary").replaceChildren(...[[t("הוצאות חיוניות"), s.essential], [t("הוצאות גמישות"), s.flexible], [t("פנוי בכל חודש"), s.balance]]
    .flatMap(([label, value]) => [el("dt", "", label), el("dd", "", money(value))]));

  const usage = categoryRows(monthSpending(expenses, state.gifts, today()), state.categoryBudgets);
  renderCategoryChart($("category-chart"), usage);
  renderAlerts($("home-alerts"), $("home-alerts-list"), { rows: usage, expenses, oneTime: state.gifts, goals: allGoals(state),
    income: income + earned, spent: s.total_expenses + once }, today());
  $("category-hint").hidden = Object.keys(state.categoryBudgets).length > 0;
  $("no-expenses").hidden = expenses.length > 0;
  $("expenses").replaceChildren(...expenses.map((e) => expenseRow(e, true)));
  $("home-expenses").replaceChildren(...(expenses.length
    ? [...expenses].sort((a, b) => b.amount - a.amount).slice(0, 4).map((e) => expenseRow(e, false))
    : [el("li", "muted", t("עוד אין הוצאות."))]));

  // Without a first goal but with others, the home page shows their list and not an invitation to set a goal.
  const others = (state.extraGoals ?? []).some((g) => !g.archived);
  $("home-goal").closest("section").hidden = !goal && others;
  $("goal-light").hidden = $("home-light").hidden = !goal;
  $("home-add-saving").hidden = $("savings").hidden = !goal;
  $("home-goal-link").textContent = goal ? t("ליעד שלי") : t("הגדרת יעד");
  renderOneTime(state.gifts);
  renderReports();
  renderGoals();
  renderWishlist();
  renderChallenges();
  renderSimulator();
  $("edit-goal").hidden = !goal; // without a goal the form is already the first thing to fill in
  if (!goal) {
    updateGift({ achieved: false });
    $("answer").replaceChildren(el("p", "muted", t("אחרי שמירת היעד נראה כאן אם אפשר להגיע אליו בזמן.")));
    $("home-goal").replaceChildren(el("p", "muted", t("על מה הייתם רוצים לחסוך? נבדוק יחד אם אפשר להגיע לזה בזמן.")));
    $("alternatives").hidden = $("my-plan").hidden = true;
    return;
  }
  const current = goalNow(goal, contributions);
  const a = assess(income, expenses, current, today());
  const review = Boolean(plan) && planNeedsReview(plan, a, current, today());
  // A plan on schedule is what counts, even when a new assessment from today would ask for more (D6).
  const onPlan = Boolean(plan) && !review && a.status !== ALREADY_ACHIEVED;
  // With several goals the main one gets what the goals above it leave, the same as on its card.
  const light = goalState(goalsPlan(allGoals(state), income, expenses, today(), onPlan ? plan.monthly : null)
    .rows.find((row) => row.goal.id === MAIN));
  renderGoalLight($("goal-light"), light);
  renderGoalLight($("home-light"), light, { previousLight: light }); // the same light, without celebrating twice
  $("home-goal").replaceChildren(...goalProgress(a, goal), ...(onPlan ? [planLine(plan, goal)]
    : review ? [el("p", "notice", t("כדאי לבדוק מחדש את התוכנית שלכם. הפרטים במסך היעד."))]
    : a.status === FEASIBLE ? [el("p", "", t("לחסוך "), el("strong", "", money(a.required_monthly)), t(" בחודש, עוד {months}.", { months: months(a.months) }))] : []));
  updateGift({ achieved: a.status === ALREADY_ACHIEVED, goal: `${goal.name}|${goal.target}`, free: freeNow() });
  renderSavings(goal, contributions);
  renderPlan(a, goal, plan, review);
  renderAnswer(a, goal, onPlan, plan && !review);
  if (onPlan) $("alternatives").hidden = true;
  else renderAlternatives(a, goal);
}

const planLine = (plan, goal) => el("p", "", t("לפי התוכנית: לחסוך "), el("strong", "", money(plan.monthly)),
  t(" בחודש, עוד {months}.", { months: months(planMonthsLeft(plan.start, goal.deadline, today())) }));

/** The confirmed plan. It never changes here; when it no longer fits, the reason is shown and the user decides (D6). */
function renderPlan(a, goal, plan, review) {
  $("my-plan").hidden = !plan;
  if (!plan) return;
  const lines = [el("p", "", t("לחסוך "), el("strong", "", money(plan.monthly)), t(" בכל חודש, החל מ-{date}.", { date: showDate(plan.start) }))];
  if (a.status === ALREADY_ACHIEVED) lines.push(el("p", "muted", t("הגעתם ליעד, והתוכנית הושלמה.")));
  if (review) {
    const why = a.balance < plan.monthly
      ? (a.balance >= 0 ? [t("כרגע פנויים "), money(a.balance), t(" בחודש, פחות ממה שתוכנן.")] : [t("כרגע ההוצאות גבוהות מההכנסה.")])
      : [t("לפי מה שנחסך עד עכשיו, הסכום החודשי הזה לא יספיק עד {date}.", { date: showDate(goal.deadline) })];
    lines.push(el("p", "notice", el("strong", "", t("כדאי לבדוק את התוכנית מחדש. ")), ...why,
      t(" התוכנית לא השתנתה. אפשר לאשר תוכנית אחרת, או להשאיר אותה כמו שהיא.")));
  }
  $("my-plan-text").replaceChildren(...lines);
}

/** Save a plan only after the user confirms it (rule 4). `plan` may change the goal's amount or deadline. */
async function choosePlan(button, goal, plan, question) {
  const replaces = state.plan ? [t(" התוכנית הקודמת שלכם תוחלף.")] : [];
  const text = [t("לחסוך "), money(plan.monthly), t(" בכל חודש. "), ...question, ...replaces];
  if (!await confirmChange(t("לאשר את התוכנית?"), t("כן, לאשר"), text)) return;
  if (await save(button, () => store.confirmPlan({ start: today(), target: goal.target, deadline: goal.deadline, ...plan }), t("התוכנית אושרה. בהצלחה!")))
    fillGoalForm();
}

/** Newest first, with the starting amount at the end, so the rows add up to what was saved. */
function renderSavings(goal, contributions) {
  const newestFirst = [...contributions].reverse().sort((a, b) => b.date.localeCompare(a.date));
  const rows = newestFirst.map((c) => {
    const row = el("li", "", el("span", "name", showDate(c.date)), money(c.amount));
    const remove = el("button", "edit", icon("remove"));
    remove.type = "button";
    remove.setAttribute("aria-label", t("הסרת החיסכון מ-{date}, {amount}", { date: showDate(c.date), amount: formatMoney(c.amount) }));
    remove.addEventListener("click", async () => {
      if (await confirmChange(t("להסיר את החיסכון?"), t("כן, להסיר"), [money(c.amount), t(" מ-{date} יירדו מהסכום שנחסך.", { date: showDate(c.date) })]))
        save(remove, () => store.removeContribution(c.id), t("החיסכון הוסר."));
    });
    row.append(remove);
    return row;
  });
  if (goal.initialSaved) rows.push(el("li", "", el("span", "name", t("סכום התחלתי")), money(goal.initialSaved)));
  if (!rows.length) rows.push(el("li", "muted", t("עוד אין חיסכון רשום. גם סכום קטן הוא התחלה.")));
  $("savings-list").replaceChildren(...rows);
}

const INCOME_LABELS = { salary: t("משכורת"), scholarship: t("מלגה"), family: t("תמיכה מהמשפחה"), other: t("הכנסה נוספת") };
const incomeName = (i) => i.name || t("הכנסה חודשית");

/** Every source of income (D28), with its category and whether it comes every month or once. */
function renderIncomes() {
  const incomes = state.incomes ?? [];
  $("no-incomes").hidden = incomes.length > 0;
  $("incomes").replaceChildren(...incomes.map((i) => {
    const edit = el("button", "edit", icon("edit"));
    edit.type = "button";
    edit.setAttribute("aria-label", t("עריכת ההכנסה {name}", { name: incomeName(i) }));
    edit.addEventListener("click", () => openIncome(i));
    return el("li", "", el("span", "tile", icon("income")), el("span", "name", incomeName(i),
      el("small", "", INCOME_LABELS[i.category], " · ", i.kind === "once" ? `${t("חד-פעמית")} · ${showDate(i.date)}` : t("קבועה"))), money(i.amount), edit);
  }));
}

/** Open the window for a new income, or for changing or removing an existing one. */
function openIncome(income) {
  editingIncome = income?.id ?? null;
  newIncomeId = income?.id ?? crypto.randomUUID(); // the same id if a save is tried again
  $("income-title").textContent = income ? t("עריכת הכנסה") : t("הכנסה חדשה");
  $("income-name").value = income ? incomeName(income) : "";
  $("income-category").value = income?.category ?? "salary";
  $("income").value = income ? typed(income.amount) : "";
  $("income-form").elements.kind.value = income?.kind ?? "fixed";
  $("income-date").value = income?.date ?? today();
  $("income-date").max = today();
  $("income-date-field").hidden = income?.kind !== "once";
  $("income-remove").hidden = !income;
  $("income-status").textContent = "";
  for (const id of ["income-name", "income", "income-date"]) $(`${id}-error`).textContent = "";
  $("income-dialog").showModal();
}

/** What a guest saved in this browser: offered to an empty account, and removable in the settings. */
function renderBrowserData(accountIsEmpty) {
  const saved = guestData;
  $("browser-data").hidden = !hasBudget(saved);
  $("copy-offer").hidden = !(store.mode === "account" && accountIsEmpty && hasBudget(saved) && !copyDeclined);
  const n = saved.expenses.length;
  const parts = [saved.income && t("הכנסה חודשית"), n && (n === 1 ? t("הוצאה אחת") : t("{n} הוצאות", { n })), saved.goal && t("יעד: {name}", { name: saved.goal.name })];
  $("copy-text").textContent = t("בדפדפן הזה שמור תקציב שנוצר בלי חשבון ({parts}).", { parts: parts.filter(Boolean).join(", ") });
}

function expenseRow(e, editable) {
  const flexible = e.kind === "flexible";
  const row = el("li", "", categoryTile(e.category ?? "other"),
    el("span", "name", e.name, el("small", "", flexible ? t("גמישה") : t("חיונית"), " · ", categoryName(e.category), e.dueDay ? " · " + t("תשלום ב-{day} בחודש", { day: e.dueDay }) : "")), money(e.amount));
  if (editable) {
    const edit = el("button", "edit", icon("edit"));
    edit.type = "button";
    edit.setAttribute("aria-label", t("עריכת ההוצאה {name}", { name: e.name }));
    edit.addEventListener("click", () => openExpense(e));
    row.append(edit);
  }
  return row;
}

function goalProgress(a, goal) {
  const { percent } = meterFacts(a);
  const bar = el("div", "progress", el("span"));
  bar.setAttribute("aria-hidden", "true");
  bar.firstChild.style.width = `${percent}%`;
  const figure = (label, value) => el("div", "", el("span", "muted", label), el("strong", "", money(value)));
  return [el("div", "goal-head",
      el("p", "", el("strong", "", goal.name), el("small", "muted", money(a.target), t(" עד {date}", { date: showDate(goal.deadline) }))),
      el("p", "goal-percent", `${percent}%`)),
    bar,
    el("div", "goal-figures", figure(t("נחסך עד כה"), a.saved), figure(t("נותר לחסוך"), a.remaining), figure(t("יעד כולל"), a.target))];
}

function renderAnswer(a, goal, onPlan, planFits) {
  const lines = [el("p", "", el("strong", "", goal.name), ": ", money(a.target), t(" עד {date}", { date: showDate(goal.deadline) })),
    ...goalMeter(a, onPlan ? state.plan.monthly : null)];
  if (a.status === ALREADY_ACHIEVED) {
    lines.push(el("p", "", t("כל הסכום כבר נחסך. כל הכבוד!")));
  } else if (onPlan) {
    lines.push(el("p", "", t("אתם בקצב של התוכנית שאישרתם.")));
  } else if (a.status === NEEDS_UPDATED_INFO) {
    lines.push(el("p", "", t("נשאר פחות מחודש עד התאריך, ולכן אי אפשר לחשב חיסכון חודשי. אפשר לבחור תאריך של לפחות חודש מהיום.")));
  } else {
    // when it fits, the meter already shows the monthly amount and the time
    if (a.status !== FEASIBLE) lines.push(el("p", "", t("צריך לחסוך "), el("strong", "", money(a.required_monthly)), t(" בכל חודש, במשך {months}.", { months: months(a.months) })));
    if (a.status === FEASIBLE) lines.push(el("p", "", t("זה מתאים לתקציב שלכם, ויישארו עוד "), el("strong", "", money(a.monthly_remainder)), t(" בחודש.")));
    else if (a.balance > 0) lines.push(el("p", "", t("כרגע פנויים "), el("strong", "", money(a.balance)), t(" בחודש. בואו נראה מה אפשר להתאים.")));
    else if (a.balance === 0) lines.push(el("p", "", t("כרגע ההוצאות שוות להכנסה, אז לא נשאר סכום פנוי לחיסכון.")));
    else lines.push(el("p", "", t("כרגע ההוצאות גבוהות מההכנסה ב-"), el("strong", "", money(-a.balance)), t(" בחודש.")));
  }
  if (a.status === FEASIBLE && !planFits) {
    const confirm = el("button", "primary", t("לאשר את זה כתוכנית שלי"));
    confirm.type = "button";
    confirm.addEventListener("click", () => choosePlan(confirm, goal, { monthly: a.required_monthly }, [t("היעד וההוצאות לא ישתנו.")]));
    lines.push(confirm);
  }
  $("answer").replaceChildren(...lines);
}

function renderAlternatives(a, goal) {
  const cards = [];
  const rows = []; // the same options as the cards, side by side
  let rejected = 0;
  const offer = (type, title, content, choose, row) => {
    if (shouldShowSuggestion(type, state.fingerprint, state.rejections, compareAgain)) {
      cards.push(alternative(type, title, content, choose));
      rows.push({ title, ...row });
    } else rejected += 1;
  };
  if (a.alt_a?.available) {
    offer("alt_a", t("א. יותר זמן"), [
      el("p", "", t("אותו סכום, עד "), el("strong", "", showDate(a.alt_a.deadline)), ` (${months(a.alt_a.months)}).`),
      el("p", "", t("חוסכים "), money(a.alt_a.required_monthly), t(" בחודש, ונשארים "), money(a.alt_a.monthly_remainder), "."),
      el("p", "muted", t("היתרון: לא מוותרים על שום דבר בתקציב. המחיר: מגיעים ליעד מאוחר יותר.")),
    ], (button) => choosePlan(button, goal, { monthly: a.alt_a.required_monthly, deadline: a.alt_a.deadline },
      [t("התאריך של היעד ישתנה מ-{from} ל-{to}.", { from: showDate(goal.deadline), to: showDate(a.alt_a.deadline) })]),
    { monthly: a.alt_a.required_monthly, deadline: a.alt_a.deadline, target: goal.target });
  }
  if (a.alt_b?.available) {
    offer("alt_b", t("ב. סכום יעד אחר"), [
      el("p", "", t("אותו תאריך, עם יעד של "), el("strong", "", money(a.alt_b.target)), "."),
      el("p", "", t("חוסכים "), money(a.alt_b.required_monthly), t(" בחודש, שזה כל הסכום הפנוי.")),
      el("p", "muted", t("היתרון: מגיעים בזמן. המחיר: סכום קטן יותר, ובלי מרווח להפתעות.")),
    ], (button) => choosePlan(button, goal, { monthly: a.alt_b.required_monthly, target: a.alt_b.target },
      [t("סכום היעד ישתנה מ-"), money(goal.target), t(" ל-"), money(a.alt_b.target), "."]),
    { monthly: a.alt_b.required_monthly, deadline: goal.deadline, target: a.alt_b.target });
  }
  if (a.alt_c?.available) {
    offer("alt_c", t("ג. התאמת הוצאות גמישות"), [
      el("p", "", t("אותו יעד ואותו תאריך, אם מפנים עוד "), el("strong", "", money(a.alt_c.reduction_needed)), t(" בחודש.")),
      el("p", "", t("יש לכם "), money(a.alt_c.flexible_total), t(" בהוצאות גמישות. אתם בוחרים מה להוריד וכמה.")),
      el("p", "muted", t("היתרון: מגיעים ליעד המלא בזמן. המחיר: פחות כסף לדברים גמישים. הוצאות חיוניות לא משתנות.")),
    ], () => openCuts(a, goal), { monthly: a.required_monthly, deadline: goal.deadline, target: goal.target, cut: a.alt_c.reduction_needed });
  }
  if (rejected && !cards.length) cards.push(el("p", "muted", t("דחיתם את ההצעות למצב הנוכחי. אם הנתונים ישתנו, נציג הצעות חדשות.")));
  if (!cards.length && a.alt_c) {
    cards.push(el("div", "card", el("p", "", t("כדי להגיע ליעד הזה בזמן חסרים "), el("strong", "", money(a.alt_c.reduction_needed)),
      t(" בחודש. אפשר לנסות תאריך רחוק יותר, סכום אחר, או לעדכן את ההכנסה וההוצאות אם משהו השתנה."))));
  }
  $("alternative-list").replaceChildren(...cards);
  $("alternative-compare").hidden = rows.length < 2; // one option has nothing to be compared with
  $("alternative-compare").replaceChildren(...(rows.length < 2 ? [] : [compareTable(rows)]));
  $("compare-again").hidden = !rejected;
  $("alternatives").hidden = !cards.length;
}

function compareTable(rows) {
  const head = (scope, ...children) => Object.assign(el("th", "", ...children), { scope });
  const shortDate = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(locale, { day: "numeric", month: "numeric", year: "numeric", timeZone: "UTC" });
  return el("table", "",
    el("caption", "", t("השוואה מהירה")),
    el("thead", "", el("tr", "", ...[t("אפשרות"), t("בחודש"), t("עד תאריך"), t("סכום היעד")].map((text) => head("col", text)))),
    el("tbody", "", ...rows.map((row) => el("tr", "",
      head("row", row.title, ...(row.cut ? [el("small", "", t("להוריד מהגמישות: "), money(row.cut))] : [])),
      el("td", "", money(row.monthly)), el("td", "", shortDate(row.deadline)), el("td", "", money(row.target))))));
}

function alternative(type, title, content, choose) {
  const yes = el("button", "primary", t("בחירה באפשרות הזאת")), no = el("button", "secondary", t("לא מתאים לי"));
  yes.type = no.type = "button";
  yes.addEventListener("click", () => choose(yes));
  no.setAttribute("aria-label", t("לא מתאים לי: {title}", { title }));
  no.addEventListener("click", () => {
    compareAgain = false;
    save(no, () => store.rejectSuggestion({ type, fingerprint: state.fingerprint }), t("לא נציג את ההצעה הזאת שוב, אלא אם הנתונים ישתנו."));
  });
  return el("article", "card alternative", el("h3", "", title), ...content, el("div", "buttons", yes, no));
}

/** Alternative C: the user decides how much to take from each flexible expense. Nothing changes until they confirm. */
function openCuts(a, goal) {
  const needed = a.alt_c.reduction_needed;
  const fields = state.expenses.filter((e) => e.kind === "flexible" && e.amount > 0).map((expense, i) => {
    const input = el("input"), error = el("span", "field-error");
    Object.assign(input, { id: `cut-${i}`, inputMode: "decimal", autocomplete: "off", dir: "ltr", placeholder: "0" });
    error.id = `cut-${i}-error`;
    input.setAttribute("aria-describedby", error.id);
    input.addEventListener("input", () => { $("cuts-status").textContent = ""; showTotal(); });
    return { expense, input, label: el("label", "", el("span", "", expense.name, t(", עכשיו "), money(expense.amount)), input, error) };
  });
  const cut = ({ input }) => parseAmount(input.value.trim() || "0");
  const total = () => fields.reduce((sum, field) => sum + (cut(field) ?? 0), 0);
  function showTotal() { $("cuts-total").replaceChildren(t("בחרתם להוריד "), el("strong", "", money(total())), t(" מתוך "), money(needed), "."); }

  $("cuts-text").replaceChildren(t("צריך לפנות עוד "), el("strong", "", money(needed)), t(" בחודש. כתבו כמה להוריד מכל הוצאה."),
    ...(state.plan ? [t(" התוכנית הקודמת שלכם תוחלף.")] : []));
  $("cuts-list").replaceChildren(...fields.map((field) => field.label));
  $("cuts-status").textContent = "";
  showTotal();
  $("cuts-form").onsubmit = async (event) => {
    event.preventDefault();
    $("cuts-status").textContent = "";
    if (!validate(fields.map((field) => [field.input, cut(field) === null ? AMOUNT_HELP
      : cut(field) > field.expense.amount ? t("אפשר להוריד עד {amount}.", { amount: formatMoney(field.expense.amount) }) : ""]))) return;
    if (total() < needed) { $("cuts-status").textContent = t("צריך להוריד לפחות {amount} ביחד. אפשר גם לבחור באפשרות אחרת.", { amount: formatMoney(needed) }); return; }
    const changes = reduceExpenses(state.expenses, Object.fromEntries(fields.map((field) => [field.expense.id, cut(field)])));
    const plan = { monthly: a.required_monthly, start: today(), target: goal.target, deadline: goal.deadline, changes };
    if (await save($("cuts-form").querySelector("[type=submit]"), () => store.confirmPlan(plan), t("התוכנית אושרה וההוצאות עודכנו. בהצלחה!"),
      (text) => { $("cuts-status").textContent = text; })) $("cuts-dialog").close();
  };
  $("cuts-dialog").showModal();
}

/** Ask before a change. Closing the window with Escape counts as "no". */
function confirmChange(title, yes, question) {
  const dialog = $("confirm");
  $("confirm-title").textContent = title;
  $("confirm-yes").textContent = yes;
  dialog.returnValue = "no";
  // Amounts are copied, because the same element can't be in the card and in the window.
  $("confirm-text").replaceChildren(...question.map((part) => (typeof part === "string" ? part : part.cloneNode(true))));
  dialog.showModal();
  return new Promise((resolve) => dialog.addEventListener("close", () => resolve(dialog.returnValue === "yes"), { once: true }));
}

// ---------- forms ----------
/** Agorot as the user would type it: 120050 -> "1200.50". */
const typed = (agorot) => formatMoney(agorot).replace(/[₪,]/g, "");

function fillGoalForm() {
  const { goal } = state;
  if (!goal) return;
  $("goal-name").value = goal.name;
  $("goal-target").value = typed(goal.target);
  $("goal-saved").value = typed(goal.initialSaved);
  $("goal-deadline").value = goal.deadline;
}
function fillForms() {
  fillGoalForm();
}

/** Open the window for a new expense, or for changing or removing an existing one. */
function openExpense(expense) {
  editing = expense;
  $("expense-title").textContent = expense ? t("עריכת הוצאה") : t("הוצאה חדשה");
  $("expense-name").value = expense?.name ?? "";
  $("expense-amount").value = expense ? typed(expense.amount) : "";
  $("expense-form").elements.kind.value = expense?.kind ?? "essential";
  $("expense-form").elements.category.value = expense?.category ?? "other";
  // A hidden category is not offered, except to the expense that already has it.
  for (const input of $("expense-categories").querySelectorAll("input"))
    input.parentElement.hidden = CATEGORIES.some(([id, , , , hidden]) => id === input.value && hidden) && !input.checked;
  $("expense-remove").hidden = !expense;
  onceId = crypto.randomUUID();
  $("expense-when").hidden = Boolean(expense); // an existing monthly expense stays monthly
  $("expense-form").elements.when.value = "monthly";
  $("expense-date-field").hidden = true;
  $("expense-due-field").hidden = false;
  $("expense-due").value = expense?.dueDay ?? "";
  $("expense-date").value = $("expense-date").max = today();
  $("expense-status").textContent = "";
  validate([[$("expense-name"), ""], [$("expense-amount"), ""], [$("expense-date"), ""], [$("expense-due"), ""]]);
  $("expense-dialog").showModal();
  // A new expense starts at the top of the list; an edited one shows its own category.
  if (expense) $("expense-categories").querySelector("input:checked")?.parentElement.scrollIntoView({ block: "nearest" });
  else $("expense-categories").scrollTop = 0;
}

function openSaving(goal = null) {
  savingId = crypto.randomUUID();
  savingGoal = goal && goal.id !== MAIN ? goal : null;
  $("saving-title").textContent = savingGoal ? t("הוספת חיסכון: {name}", { name: savingGoal.name }) : t("הוספת חיסכון");
  $("saving-amount").value = "";
  $("saving-date").value = $("saving-date").max = today();
  $("saving-status").textContent = "";
  validate([[$("saving-amount"), ""], [$("saving-date"), ""]]);
  $("saving-dialog").showModal();
}

/** A budget field for each category, the choices in the expense window and the list for managing categories. */
function renderCategoryControls() {
  $("expense-categories").replaceChildren();
  $("category-fields").replaceChildren();
  for (const [id, label, , , hidden] of CATEGORIES) {
    const choice = el("input");
    Object.assign(choice, { type: "radio", name: "category", value: id });
    $("expense-categories").append(el("label", "", choice, categoryTile(id), label));
    const input = el("input", "");
    input.id = `budget-${id}`;
    input.inputMode = "decimal";
    input.dir = "ltr";
    input.autocomplete = "off";
    input.value = state.categoryBudgets[id] ? state.categoryBudgets[id] / 100 : "";
    const field = el("label", "", el("span", "budget-name", categoryTile(id), label), input);
    field.hidden = hidden;
    $("category-fields").append(field);
  }
  $("category-list").replaceChildren(...CATEGORIES.map(([id, label, , , hidden]) => {
    const edit = el("button", "edit", icon("edit"));
    edit.type = "button";
    edit.setAttribute("aria-label", t("עריכת הקטגוריה {name}", { name: label }));
    edit.addEventListener("click", () => openCategory(id));
    const toggle = el("button", "secondary category-toggle", hidden ? t("להציג") : t("להסתיר"));
    toggle.type = "button";
    toggle.hidden = id === "other"; // every expense needs somewhere to go
    toggle.setAttribute("aria-label", hidden ? t("להציג את הקטגוריה {name}", { name: label }) : t("להסתיר את הקטגוריה {name}", { name: label }));
    toggle.addEventListener("click", () => save(toggle, () => store.saveCategory({ ...settingOf(id), hidden: !hidden }),
      hidden ? t("הקטגוריה מוצגת שוב.") : t("הקטגוריה הוסתרה. ההוצאות שלה נשמרו.")));
    return el("li", hidden ? "is-hidden" : "", categoryTile(id),
      el("span", "name", label, el("small", "", hidden ? t("מוסתרת") : "")), edit, toggle);
  }));
}

/** What is saved for a category; a built-in name that was not changed stays null, so it follows the language. */
function settingOf(id) {
  const [, name, colour, picture, hidden] = CATEGORIES.find((c) => c[0] === id);
  const original = BUILT_IN.find((c) => c[0] === id)?.[1];
  return { id, name: name === original ? null : name, colour, icon: picture, hidden };
}

/** The window for a new category (no id) or for changing one. */
function openCategory(id) {
  const [, name, colour, picture] = id ? CATEGORIES.find((c) => c[0] === id) : [null, "", "#4F46E5", "other"];
  editingCategory = id ?? `c-${crypto.randomUUID()}`;
  $("category-title").textContent = id ? t("עריכת קטגוריה") : t("קטגוריה חדשה");
  $("category-name").value = name;
  $("category-colour").value = colour;
  $("category-edit-form").elements.picture.value = picture;
  $("category-status").textContent = "";
  validate([[$("category-name"), ""]]);
  $("category-dialog").showModal();
}

function setUpCategories() {
  for (const [id, label] of BUILT_IN) {
    const choice = el("input");
    Object.assign(choice, { type: "radio", name: "picture", value: id });
    choice.setAttribute("aria-label", t("אייקון: {name}", { name: label }));
    const picture = categoryTile(id);
    picture.querySelector("use").setAttribute("href", `img/icons.svg#cat-${id}`); // the icon itself, whatever the user changed
    $("category-icons").append(el("label", "", choice, picture));
  }
  $("new-category").addEventListener("click", () => openCategory());
  $("category-cancel").addEventListener("click", () => $("category-dialog").close());
  $("category-edit-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget, id = editingCategory, typedName = $("category-name").value.trim();
    const taken = CATEGORIES.some(([other, name]) => other !== id && name.toLowerCase() === typedName.toLowerCase());
    if (!validate([[$("category-name"), !typedName ? t("צריך לתת שם לקטגוריה.") : taken ? t("כבר יש קטגוריה בשם הזה.") : ""]])) return;
    const original = BUILT_IN.find((c) => c[0] === id)?.[1];
    const setting = { id, name: typedName === original ? null : typedName, colour: $("category-colour").value,
      icon: form.elements.picture.value, hidden: CATEGORIES.find((c) => c[0] === id)?.[4] ?? false };
    if (await save(form.querySelector("button[type=submit]"), () => store.saveCategory(setting), t("הקטגוריה נשמרה."),
      (text) => { $("category-status").textContent = text; })) $("category-dialog").close();
  });
  $("category-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const amounts = CATEGORIES.map(([id]) => {
      const text = $(`budget-${id}`).value.trim();
      return [id, text ? parseAmount(text) : 0]; // empty = no budget
    });
    const bad = amounts.find(([, amount]) => amount === null);
    $("category-error").textContent = bad ? AMOUNT_HELP : "";
    if (bad) return $(`budget-${bad[0]}`).focus();
    save(event.currentTarget.querySelector("button[type=submit]"), async () => {
      for (const [id, amount] of amounts)
        if (amount !== (state.categoryBudgets[id] ?? 0)) await store.setCategoryBudget(id, amount);
    }, t("התקציב נשמר."));
  });
}

function setUpForms() {
  setUpCategories();
  const onSubmit = (id, handler) => $(id).addEventListener("submit", (event) => {
    event.preventDefault();
    handler(event.currentTarget, event.currentTarget.querySelector("button[type=submit]"));
  });

  const changeIncome = async (button, action, done) => {
    if (await save(button, action, done, (text) => { $("income-status").textContent = text; })) $("income-dialog").close();
  };
  onSubmit("income-form", (form, button) => {
    const name = $("income-name").value.trim(), amount = parseAmount($("income").value);
    const kind = form.elements.kind.value, date = $("income-date").value;
    if (!validate([[$("income-name"), name ? "" : t("צריך לתת שם להכנסה.")],
      [$("income"), amount === null ? AMOUNT_HELP : amount === 0 ? t("הסכום צריך להיות גדול מ-0.") : ""],
      [$("income-date"), kind !== "once" || (DATE.test(date) && date <= today()) ? "" : t("צריך לבחור את התאריך של היום או תאריך שעבר.")]])) return;
    const income = { id: newIncomeId, name, category: $("income-category").value, amount, kind, date };
    changeIncome(button, () => store.saveIncome(income), editingIncome ? t("ההכנסה עודכנה.") : t("ההכנסה נוספה."));
  });
  $("add-income").addEventListener("click", () => openIncome(null));
  $("income-form").addEventListener("change", (event) => {
    if (event.target.name === "kind") $("income-date-field").hidden = event.target.value !== "once";
  });
  $("income-cancel").addEventListener("click", () => $("income-dialog").close());
  $("income-remove").addEventListener("click", (event) =>
    changeIncome(event.currentTarget, () => store.removeIncome(editingIncome), t("ההכנסה הוסרה.")));

  onSubmit("expense-form", (form, button) => {
    const name = $("expense-name").value.trim(), amount = parseAmount($("expense-amount").value);
    const once = form.elements.when.value === "once", date = $("expense-date").value;
    if (!validate([[$("expense-name"), name ? "" : t("צריך לתת שם להוצאה.")],
      [$("expense-amount"), amount === null ? AMOUNT_HELP : once && amount === 0 ? t("הסכום צריך להיות גדול מ-0.") : ""],
      [$("expense-date"), !once || (DATE.test(date) && date <= today()) ? "" : t("צריך לבחור את התאריך של היום או תאריך שעבר.")],
      [$("expense-due"), once || /^([1-9]|[12][0-9]|3[01])?$/.test($("expense-due").value.trim()) ? "" : t("צריך לכתוב יום בין 1 ל-31, או להשאיר ריק.")]])) return;
    const dueDay = !once && $("expense-due").value.trim() ? Number($("expense-due").value.trim()) : null;
    const expense = { name, amount, kind: form.elements.kind.value, category: form.elements.category.value, ...(dueDay && { dueDay }) }, id = editing?.id;
    saveExpense(button, () => (once ? store.addGift({ ...expense, id: onceId, date }) : id ? store.updateExpense(id, expense) : store.addExpense(expense)), id ? t("ההוצאה עודכנה.") : t("ההוצאה נוספה."), expense.category);
  });
  const saveExpense = async (button, action, done, category) => {
    if (!await save(button, action, done, (text) => { $("expense-status").textContent = text; })) return;
    $("expense-dialog").close();
    // Warn right away when this expense brought its category close to the budget, or over it.
    const row = categoryRows(monthSpending(state.expenses, state.gifts, today()), state.categoryBudgets).find((r) => r.id === category);
    if (row?.status === "near" || row?.status === "over") say(`${done} ${sentence(row)}`);
  };
  $("add-expense").addEventListener("click", () => openExpense(null));
  $("expense-form").addEventListener("change", (event) => {
    if (event.target.name !== "when") return;
    $("expense-date-field").hidden = event.target.value !== "once";
    $("expense-due-field").hidden = event.target.value === "once";
  });
  $("expense-cancel").addEventListener("click", () => $("expense-dialog").close());
  $("expense-remove").addEventListener("click", (event) =>
    saveExpense(event.currentTarget, () => store.removeExpense(editing.id), t("ההוצאה הוסרה.")));

  for (const id of ["add-saving", "home-add-saving"]) $(id).addEventListener("click", () => openSaving());
  $("saving-cancel").addEventListener("click", () => $("saving-dialog").close());
  onSubmit("saving-form", async (form, button) => {
    const amount = parseAmount($("saving-amount").value), date = $("saving-date").value;
    if (!validate([[$("saving-amount"), amount === null ? AMOUNT_HELP : amount === 0 ? t("הסכום צריך להיות גדול מ-0.") : ""],
      [$("saving-date"), DATE.test(date) && date <= today() ? "" : t("צריך לבחור את התאריך של היום או תאריך שעבר.")]])) return;
    const contribution = { id: savingId, amount, date };
    const goals = allGoals(state), goalId = savingGoal?.id ?? MAIN, before = goals.find((g) => g.id === goalId);
    // With several goals, the same money could be written down twice: ask when this month would pass what is free.
    if (goals.length > 1 && date.startsWith(today().slice(0, 7))) {
      const saved = totalContributed(thisMonth(goals.flatMap((g) => g.contributions)));
      const free = monthlySummary(state.income, state.expenses).balance + earnedInMonth(state.incomes, today()) - giftsThisMonth();
      if (saved + amount > free && !await confirmChange(t("להוסיף את החיסכון?"), t("כן, להוסיף"),
        [t("עם הסכום הזה, החיסכון שנרשם החודש גבוה מהכסף הפנוי. כדאי לוודא שזה לא כסף שכבר נרשם ביעד אחר.")])) return;
    }
    const add = savingGoal ? () => store.addGoalSaving(goalId, contribution) : () => store.addContribution(contribution);
    if (await save(button, add, t("החיסכון נוסף. כל הכבוד!"), (text) => { $("saving-status").textContent = text; })) {
      $("saving-dialog").close();
      const message = before && cheer(before, before.saved + amount);
      if (message) say(message);
    }
  });

  // The goal form sits below the results on a phone, so this button goes straight to it.
  const toGoalForm = () => {
    $("goal-form").scrollIntoView({ block: "start" });
    $("goal-name").focus({ preventScroll: true });
  };
  $("edit-goal").addEventListener("click", toGoalForm);

  // Quick actions on the home page: each one opens something that already exists.
  const go = (view, then) => {
    addEventListener("hashchange", then, { once: true }); // runs after showView
    location.hash = view;
  };
  $("qa-expense").addEventListener("click", () => openExpense(null));
  $("qa-income").addEventListener("click", () => openIncome(null));
  $("qa-saving").addEventListener("click", () => (state.goal ? openSaving()
    : (state.extraGoals ?? []).some((g) => !g.archived) ? go("goal", () => $("goals-section").scrollIntoView()) : go("goal", toGoalForm)));
  $("qa-goal").addEventListener("click", () => go("goal", toGoalForm));

  $("cuts-cancel").addEventListener("click", () => $("cuts-dialog").close());
  $("compare-again").addEventListener("click", () => { compareAgain = true; render(); });
  $("remove-plan").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    if (await confirmChange(t("לבטל את התוכנית?"), t("כן, לבטל"), [t("היעד, ההוצאות והחיסכון יישארו כמו שהם.")]))
      save(button, () => store.removePlan(), t("התוכנית בוטלה."));
  });

  onSubmit("goal-form", (form, button) => {
    const name = $("goal-name").value.trim(), target = parseAmount($("goal-target").value);
    const initialSaved = parseAmount($("goal-saved").value.trim() || "0"), deadline = $("goal-deadline").value;
    if (validate([[$("goal-name"), name ? "" : t("צריך לתת שם ליעד.")],
      [$("goal-target"), target === null ? AMOUNT_HELP : target === 0 ? t("היעד צריך להיות גדול מ-0.") : ""],
      [$("goal-saved"), initialSaved === null ? AMOUNT_HELP : ""],
      [$("goal-deadline"), DATE.test(deadline) && deadline > today() ? "" : t("צריך לבחור תאריך עתידי.")]]))
      save(button, () => store.setGoal({ name, target, initialSaved, deadline }), t("היעד נשמר."));
  });

  $("fill-example").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    if (await save(button, saveExample, t("אלה נתוני דוגמה. אפשר לשנות או להסיר כל פרט."))) fillForms();
  });
}

function setUpBrowserData() {
  const guest = createGuestStore();
  $("copy-yes").addEventListener("click", async (event) => {
    if (await save(event.currentTarget, async () => store.importBudget(await guest.exportAll()), t("התקציב הועתק לחשבון."))) fillForms();
  });
  $("copy-no").addEventListener("click", () => { copyDeclined = true; render(); });
  $("clear-browser").addEventListener("click", async () => {
    const question = [store.mode === "account" ? t("התקציב שנשמר בלי חשבון יימחק מהדפדפן הזה. מה ששמור בחשבון יישאר.")
      : t("ההכנסה, ההוצאות, היעד, התוכנית והחיסכון יימחקו מהדפדפן הזה, ואי אפשר לשחזר אותם.")];
    if (!await confirmChange(t("למחוק את הנתונים מהדפדפן?"), t("כן, למחוק"), question)) return;
    await guest.clear();
    location.reload(); // start clean, with empty forms
  });
}

function setUpSettings(user) {
  $("mode").textContent = user ? t("מחוברים בתור {name}. הנתונים נשמרים בחשבון ונגישים מכל מכשיר.", { name: user.username })
    : t("מצב אורח: הנתונים נשמרים רק בדפדפן הזה. עם חשבון הם נגישים מכל מכשיר.");
  if (user) $("greeting").textContent = t("שלום, {name}", { name: user.username });
  $("guest-links").hidden = Boolean(user);
  $("member-links").hidden = !user;
  for (const [id, enabled, choose] of [["celebrations", celebrationsEnabled, setCelebrationsEnabled],
    ["celebration-sounds", soundsEnabled, setSoundsEnabled]]) {
    $(id).checked = enabled();
    $(id).addEventListener("change", (event) => {
      if (!choose(event.currentTarget.checked)) say(t("לא הצלחנו לשמור את הבחירה בדפדפן הזה."));
    });
  }
}

/** An invented student budget (profile "dana" in tests/vectors.json), offered only when nothing is saved yet. */
async function saveExample() {
  await store.setIncome(400000);
  for (const [name, amount, kind, category] of [[t("שכר דירה וחשבונות"), 180000, "essential", "rent"],
    [t("אוכל וסופר"), 80000, "essential", "food"], [t("תחבורה ציבורית"), 25000, "essential", "transport"],
    [t("קפה ומסעדות"), 25000, "flexible", "restaurants"], [t("מנויים וסטרימינג"), 10000, "flexible", "subscriptions"]])
    await store.addExpense({ name, amount, kind, category });
  await store.setGoal({ name: t("מחשב נייד"), target: 600000, initialSaved: 0, deadline: addMonths(today(), 6) });
}

export async function initPlan() {
  try {
    const { auth, user } = await getSession();
    store = getStore({ auth, user });
    if (user) say(t("טוענים את הנתונים שלכם…")); // a slow connection shouldn't look like an empty page
    setUpSettings(user);
    updateGift = setUpGift({ boxes: [$("gift"), $("home-gift")], dialog: $("gift-dialog"), today,
      record: (gift, button) => save(button, () => store.addGift(gift), t("ההוצאה נוספה."), (text) => say(text, "error")) });
    renderGoals = setUpGoals({ getState: () => state, today, store: () => store, save, confirmChange, openSaving,
      editMain: (changes) => {
        location.hash = "goal";
        fillGoalForm();
        if (changes.deadline) $("goal-deadline").value = changes.deadline;
        if (changes.target) $("goal-target").value = changes.target / 100;
        $("goal-form").scrollIntoView({ block: "start" });
        $("goal-name").focus({ preventScroll: true });
      } });
    renderWishlist = setUpWishlist({ getState: () => state, budget: budgetNow, today, store: () => store, save, confirmChange,
      newGoal: (values) => renderGoals.open(null, values) });
    renderSimulator = setUpSimulator({ getState: () => state, today });
    setUpAssistant({ current: () => ({ state, budget: budgetNow() }), today });
    renderChallenges = setUpChallenges({ getState: () => state, today, store: () => store, save, confirmChange, say });
    renderReports = setUpReports(reportState, today, (record, button, showError) =>
    save(button, () => store.saveMonth(record), t("הנתונים של החודש תוקנו."), showError));
    await load();
    say("");
    if (auth && !user && !hasBudget(state)) showWelcome(); // someone new, on a site that has accounts
  } catch (e) {
    say(e.message, "error"); // never fall back to guest data when an account can't be reached
    return;
  }
  setUpForms();
  setUpBrowserData();
  fillForms();
  showView(false);
  addEventListener("hashchange", () => showView(true));
}
