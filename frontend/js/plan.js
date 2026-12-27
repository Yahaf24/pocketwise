// The app (frontend/index.html): home, budget, goal and settings screens in one page. It reads the forms, saves through
// storage.js (this browser for guests, the server for accounts) and shows what engine.js calculates. No amount is calculated here.
// The goal changes only when the user saves the form or confirms an alternative (CLAUDE.md rules 3 and 4).

import { lang, locale, t } from "./i18n.js";
import { getAuth } from "./auth.js";
import { ALREADY_ACHIEVED, FEASIBLE, NEEDS_UPDATED_INFO, addMonths, assess, formatMoney, goalLight, monthlySummary, parseAmount, totalContributed } from "./engine.js";
import { renderGoalLight } from "./goal-light.js";
import { celebrationsEnabled, setCelebrationsEnabled } from "./motion-settings.js";
import { createGuestStore, getStore, hasBudget } from "./storage.js";

const $ = (id) => document.getElementById(id);
const AMOUNT_HELP = t("צריך למלא סכום, למשל 1200 או 49.90.");

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const VIEWS = ["home", "budget", "goal", "settings"];

let store;
let savingId = null; // made when the savings window opens, so a double click is recorded once (D7)
let guestData; // what is saved in this browser without an account
let copyDeclined = false; // the user said "not now", so don't offer again in this visit
let editing = null; // the expense open in the window, or null when adding a new one
let state = { income: 0, expenses: [], goal: null, contributions: [] };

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

async function load() {
  const [income, expenses, goal, contributions] =
    await Promise.all([store.getIncome(), store.listExpenses(), store.getGoal(), store.listContributions()]);
  state = { income, expenses, goal, contributions };
  guestData = await createGuestStore().exportAll();
  render();
}

// ---------- results ----------
function render() {
  const { income, expenses, goal, contributions } = state;
  const empty = !hasBudget(state);
  renderBrowserData(empty);
  $("welcome").hidden = !empty || !$("copy-offer").hidden;
  $("overview").hidden = empty;

  const s = monthlySummary(income, expenses);
  const rows = [["essential", t("חיוניות"), s.essential], ["flexible", t("גמישות"), s.flexible], ["free", t("פנוי"), Math.max(s.balance, 0)]];
  const whole = Math.max(income, s.total_expenses, 1);
  $("balance-title").textContent = s.balance < 0 ? t("כרגע חסר לי בכל חודש") : t("פנוי לי בכל חודש");
  $("balance").replaceChildren(money(Math.abs(s.balance)));
  $("split").replaceChildren(...rows.map(([kind, , value]) => {
    const part = el("span", kind);
    part.style.width = `${(100 * value) / whole}%`; // only the bar's width; the amounts come from the engine
    return part;
  }));
  $("split-text").replaceChildren(...rows.map(([kind, label, value]) => el("li", kind, `${label} `, money(value))));
  $("summary").replaceChildren(...[[t("הוצאות חיוניות"), s.essential], [t("הוצאות גמישות"), s.flexible], [t("פנוי בכל חודש"), s.balance]]
    .flatMap(([label, value]) => [el("dt", "", label), el("dd", "", money(value))]));

  $("no-expenses").hidden = expenses.length > 0;
  $("expenses").replaceChildren(...expenses.map((e) => expenseRow(e, true)));
  $("home-expenses").replaceChildren(...(expenses.length
    ? [...expenses].sort((a, b) => b.amount - a.amount).slice(0, 4).map((e) => expenseRow(e, false))
    : [el("li", "muted", t("עוד אין הוצאות."))]));

  $("goal-light").hidden = $("home-light").hidden = !goal;
  $("home-add-saving").hidden = $("savings").hidden = !goal;
  $("home-goal-link").textContent = goal ? t("ליעד שלי") : t("הגדרת יעד");
  if (!goal) {
    $("answer").replaceChildren(el("p", "muted", t("אחרי שמירת היעד נראה כאן אם אפשר להגיע אליו בזמן.")));
    $("home-goal").replaceChildren(el("p", "muted", t("על מה הייתם רוצים לחסוך? נבדוק יחד אם אפשר להגיע לזה בזמן.")));
    $("alternatives").hidden = true;
    return;
  }
  const saved = goal.initialSaved + totalContributed(contributions);
  const a = assess(income, expenses, { target: goal.target, saved, deadline: goal.deadline }, today());
  const light = goalLight(a.status);
  renderGoalLight($("goal-light"), light);
  renderGoalLight($("home-light"), light, { previousLight: light }); // the same light, without celebrating twice
  $("home-goal").replaceChildren(...goalProgress(a, goal), ...(a.status === FEASIBLE
    ? [el("p", "", t("לחסוך "), el("strong", "", money(a.required_monthly)), t(" בחודש, עוד {months}.", { months: months(a.months) }))] : []));
  renderSavings(goal, contributions);
  renderAnswer(a, goal);
  renderAlternatives(a, goal);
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
  const row = el("li", "", el("span", flexible ? "tile flex" : "tile", icon(e.kind)),
    el("span", "name", e.name, el("small", "", flexible ? t("גמישה") : t("חיונית"))), money(e.amount));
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
  const bar = el("div", "progress", el("span"));
  bar.setAttribute("aria-hidden", "true");
  bar.firstChild.style.width = `${Math.min(100, (100 * a.saved) / a.target)}%`;
  return [el("p", "", el("strong", "", goal.name), ": ", money(a.target), t(" עד {date}", { date: showDate(goal.deadline) })), bar,
    el("p", "muted", t("נחסכו "), money(a.saved), t(" מתוך "), money(a.target))];
}

function renderAnswer(a, goal) {
  const lines = goalProgress(a, goal);
  if (a.status === ALREADY_ACHIEVED) {
    lines.push(el("p", "", t("כל הסכום כבר נחסך. כל הכבוד!")));
  } else if (a.status === NEEDS_UPDATED_INFO) {
    lines.push(el("p", "", t("נשאר פחות מחודש עד התאריך, ולכן אי אפשר לחשב חיסכון חודשי. אפשר לבחור תאריך של לפחות חודש מהיום.")));
  } else {
    lines.push(el("p", "", t("צריך לחסוך "), el("strong", "", money(a.required_monthly)), t(" בכל חודש, במשך {months}.", { months: months(a.months) })));
    if (a.status === FEASIBLE) lines.push(el("p", "", t("זה מתאים לתקציב שלכם, ויישארו עוד "), el("strong", "", money(a.monthly_remainder)), t(" בחודש.")));
    else if (a.balance > 0) lines.push(el("p", "", t("כרגע פנויים "), el("strong", "", money(a.balance)), t(" בחודש. בואו נראה מה אפשר להתאים.")));
    else if (a.balance === 0) lines.push(el("p", "", t("כרגע ההוצאות שוות להכנסה, אז לא נשאר סכום פנוי לחיסכון.")));
    else lines.push(el("p", "", t("כרגע ההוצאות גבוהות מההכנסה ב-"), el("strong", "", money(-a.balance)), t(" בחודש.")));
  }
  $("answer").replaceChildren(...lines);
}

function renderAlternatives(a, goal) {
  const cards = [];
  if (a.alt_a?.available) {
    cards.push(alternative(t("א. יותר זמן"), [
      el("p", "", t("אותו סכום, עד "), el("strong", "", showDate(a.alt_a.deadline)), ` (${months(a.alt_a.months)}).`),
      el("p", "", t("חוסכים "), money(a.alt_a.required_monthly), t(" בחודש, ונשארים "), money(a.alt_a.monthly_remainder), "."),
      el("p", "muted", t("היתרון: לא מוותרים על שום דבר בתקציב. המחיר: מגיעים ליעד מאוחר יותר.")),
    ], { deadline: a.alt_a.deadline }, [t("התאריך של היעד ישתנה מ-"), showDate(goal.deadline), t(" ל-"), showDate(a.alt_a.deadline), "."]));
  }
  if (a.alt_b?.available) {
    cards.push(alternative(t("ב. סכום יעד אחר"), [
      el("p", "", t("אותו תאריך, עם יעד של "), el("strong", "", money(a.alt_b.target)), "."),
      el("p", "", t("חוסכים "), money(a.alt_b.required_monthly), t(" בחודש, שזה כל הסכום הפנוי.")),
      el("p", "muted", t("היתרון: מגיעים בזמן. המחיר: סכום קטן יותר, ובלי מרווח להפתעות.")),
    ], { target: a.alt_b.target }, [t("סכום היעד ישתנה מ-"), money(goal.target), t(" ל-"), money(a.alt_b.target), "."]));
  }
  if (a.alt_c?.available) {
    cards.push(alternative(t("ג. התאמת הוצאות גמישות"), [
      el("p", "", t("אותו יעד ואותו תאריך, אם מפנים עוד "), el("strong", "", money(a.alt_c.reduction_needed)), t(" בחודש.")),
      el("p", "", t("יש לכם "), money(a.alt_c.flexible_total), t(" בהוצאות גמישות. אתם בוחרים מה לשנות, ברשימת ההוצאות.")),
      el("p", "muted", t("היתרון: מגיעים ליעד המלא בזמן. המחיר: פחות כסף לדברים גמישים. הוצאות חיוניות לא משתנות.")),
    ]));
  }
  if (!cards.length && a.alt_c) {
    cards.push(el("div", "card", el("p", "", t("כדי להגיע ליעד הזה בזמן חסרים "), el("strong", "", money(a.alt_c.reduction_needed)),
      t(" בחודש. אפשר לנסות תאריך רחוק יותר, סכום אחר, או לעדכן את ההכנסה וההוצאות אם משהו השתנה."))));
  }
  $("alternative-list").replaceChildren(...cards);
  $("alternatives").hidden = !cards.length;
}

function alternative(title, content, change, question) {
  const card = el("article", "card alternative", el("h3", "", title), ...content);
  if (change) {
    const choose = el("button", "secondary", t("בחירה באפשרות הזאת"));
    choose.type = "button";
    choose.addEventListener("click", async () => {
      if (await confirmChange(t("לעדכן את היעד?"), t("כן, לעדכן"), question)) await save(choose, () => store.setGoal({ ...state.goal, ...change }), t("היעד עודכן.")) && fillGoalForm();
    });
    card.append(choose);
  }
  return card;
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
  if (state.income) $("income").value = typed(state.income);
  fillGoalForm();
}

/** Open the window for a new expense, or for changing or removing an existing one. */
function openExpense(expense) {
  editing = expense;
  $("expense-title").textContent = expense ? t("עריכת הוצאה") : t("הוצאה חדשה");
  $("expense-name").value = expense?.name ?? "";
  $("expense-amount").value = expense ? typed(expense.amount) : "";
  $("expense-form").elements.kind.value = expense?.kind ?? "essential";
  $("expense-remove").hidden = !expense;
  $("expense-status").textContent = "";
  validate([[$("expense-name"), ""], [$("expense-amount"), ""]]);
  $("expense-dialog").showModal();
}

function openSaving() {
  savingId = crypto.randomUUID();
  $("saving-amount").value = "";
  $("saving-date").value = $("saving-date").max = today();
  $("saving-status").textContent = "";
  validate([[$("saving-amount"), ""], [$("saving-date"), ""]]);
  $("saving-dialog").showModal();
}

function setUpForms() {
  const onSubmit = (id, handler) => $(id).addEventListener("submit", (event) => {
    event.preventDefault();
    handler(event.currentTarget, event.currentTarget.querySelector("button[type=submit]"));
  });

  onSubmit("income-form", (form, button) => {
    const income = parseAmount($("income").value);
    if (validate([[$("income"), income === null ? AMOUNT_HELP : ""]])) save(button, () => store.setIncome(income), t("ההכנסה נשמרה."));
  });

  onSubmit("expense-form", (form, button) => {
    const name = $("expense-name").value.trim(), amount = parseAmount($("expense-amount").value);
    if (!validate([[$("expense-name"), name ? "" : t("צריך לתת שם להוצאה.")],
      [$("expense-amount"), amount === null ? AMOUNT_HELP : ""]])) return;
    const expense = { name, amount, kind: form.elements.kind.value }, id = editing?.id;
    saveExpense(button, () => (id ? store.updateExpense(id, expense) : store.addExpense(expense)), id ? t("ההוצאה עודכנה.") : t("ההוצאה נוספה."));
  });
  const saveExpense = async (button, action, done) => {
    if (await save(button, action, done, (text) => { $("expense-status").textContent = text; })) $("expense-dialog").close();
  };
  $("add-expense").addEventListener("click", () => openExpense(null));
  $("expense-cancel").addEventListener("click", () => $("expense-dialog").close());
  $("expense-remove").addEventListener("click", (event) =>
    saveExpense(event.currentTarget, () => store.removeExpense(editing.id), t("ההוצאה הוסרה.")));

  for (const id of ["add-saving", "home-add-saving"]) $(id).addEventListener("click", openSaving);
  $("saving-cancel").addEventListener("click", () => $("saving-dialog").close());
  onSubmit("saving-form", async (form, button) => {
    const amount = parseAmount($("saving-amount").value), date = $("saving-date").value;
    if (!validate([[$("saving-amount"), amount === null ? AMOUNT_HELP : amount === 0 ? t("הסכום צריך להיות גדול מ-0.") : ""],
      [$("saving-date"), DATE.test(date) && date <= today() ? "" : t("צריך לבחור את התאריך של היום או תאריך שעבר.")]])) return;
    const contribution = { id: savingId, amount, date };
    if (await save(button, () => store.addContribution(contribution), t("החיסכון נוסף. כל הכבוד!"),
      (text) => { $("saving-status").textContent = text; })) $("saving-dialog").close();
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
      : t("ההכנסה, ההוצאות, היעד והחיסכון יימחקו מהדפדפן הזה, ואי אפשר לשחזר אותם.")];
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
  $("celebrations").checked = celebrationsEnabled();
  $("celebrations").addEventListener("change", (event) => {
    if (!setCelebrationsEnabled(event.currentTarget.checked)) say(t("הבחירה תקפה רק עד סגירת הדף."));
  });
}

/** An invented student budget (profile "dana" in tests/vectors.json), offered only when nothing is saved yet. */
async function saveExample() {
  await store.setIncome(400000);
  for (const [name, amount, kind] of [[t("שכר דירה וחשבונות"), 180000, "essential"], [t("אוכל וסופר"), 80000, "essential"],
    [t("תחבורה ציבורית"), 25000, "essential"], [t("קפה ומסעדות"), 25000, "flexible"], [t("מנויים וסטרימינג"), 10000, "flexible"]])
    await store.addExpense({ name, amount, kind });
  await store.setGoal({ name: t("מחשב נייד"), target: 600000, initialSaved: 0, deadline: addMonths(today(), 6) });
}

export async function initPlan() {
  try {
    const auth = await getAuth();
    const user = auth ? await auth.getUser() : null;
    store = await getStore(auth);
    setUpSettings(user);
    await load();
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
