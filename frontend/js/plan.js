// Budget and goal screen (frontend/plan.html). It reads the forms, saves through storage.js (this browser for
// guests, the server for accounts) and shows what engine.js calculates. No amount is calculated here.
// The goal changes only when the user saves the form or confirms an alternative (CLAUDE.md rules 3 and 4).

import { getAuth } from "./auth.js";
import { ALREADY_ACHIEVED, FEASIBLE, NEEDS_UPDATED_INFO, addMonths, assess, formatMoney, goalLight, monthlySummary, parseAmount } from "./engine.js";
import { renderGoalLight } from "./goal-light.js";
import { getStore } from "./storage.js";

const $ = (id) => document.getElementById(id);
const AMOUNT_HELP = "צריך למלא סכום, למשל 1200 או 49.90.";

let store;
let state = { income: 0, expenses: [], goal: null };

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
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("he-IL", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}
const months = (n) => (n === 1 ? "חודש אחד" : n === 2 ? "חודשיים" : `${n.toLocaleString("he-IL")} חודשים`);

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

/** Run a save, then reload everything from where it was saved, so the screen shows what is really stored. */
async function save(button, action, done) {
  button.disabled = true;
  try {
    await action();
    await load();
    say(done);
    return true;
  } catch (e) {
    say(e instanceof RangeError ? "אחד הפרטים לא תקין. בדקו ונסו שוב." : e.message || "השמירה לא הצליחה. נסו שוב.", "error");
    return false;
  } finally {
    button.disabled = false;
  }
}

async function load() {
  const [income, expenses, goal] = await Promise.all([store.getIncome(), store.listExpenses(), store.getGoal()]);
  state = { income, expenses, goal };
  render();
}

// ---------- results ----------
function render() {
  const { income, expenses, goal } = state;
  $("example").hidden = Boolean(income || expenses.length || goal);

  $("expenses").replaceChildren(...expenses.map((e) => {
    const flexible = e.kind === "flexible";
    const remove = el("button", "secondary remove", "הסרה");
    remove.type = "button";
    remove.setAttribute("aria-label", `הסרת ההוצאה ${e.name}`);
    remove.addEventListener("click", () => save(remove, () => store.removeExpense(e.id), "ההוצאה הוסרה."));
    return el("li", "", el("span", "name", e.name), el("span", flexible ? "badge flexible" : "badge", flexible ? "גמישה" : "חיונית"),
      money(e.amount), remove);
  }));

  const s = monthlySummary(income, expenses);
  $("balance").replaceChildren(money(s.balance));
  $("balance").classList.toggle("short", s.balance < 0);
  $("summary").replaceChildren(...[["הכנסה", s.income], ["הוצאות חיוניות", s.essential], ["הוצאות גמישות", s.flexible]]
    .flatMap(([label, value]) => [el("dt", "", label), el("dd", "", money(value))]));

  $("goal-light").hidden = !goal;
  if (!goal) {
    $("answer").replaceChildren(el("p", "muted", "אחרי שמירת היעד נראה כאן אם אפשר להגיע אליו בזמן."));
    $("alternatives").hidden = true;
    return;
  }
  const a = assess(income, expenses, { target: goal.target, saved: goal.initialSaved, deadline: goal.deadline }, today());
  renderGoalLight($("goal-light"), goalLight(a.status));
  renderAnswer(a, goal);
  renderAlternatives(a, goal);
}

function renderAnswer(a, goal) {
  const lines = [el("p", "", el("strong", "", goal.name), ": ", money(a.target), ` עד ${showDate(goal.deadline)}`)];
  const bar = el("div", "progress", el("span"));
  bar.setAttribute("aria-hidden", "true");
  bar.firstChild.style.width = `${Math.min(100, (100 * a.saved) / a.target)}%`;
  lines.push(bar, el("p", "muted", "נחסכו ", money(a.saved), " מתוך ", money(a.target)));

  if (a.status === ALREADY_ACHIEVED) {
    lines.push(el("p", "", "כל הסכום כבר נחסך. כל הכבוד!"));
  } else if (a.status === NEEDS_UPDATED_INFO) {
    lines.push(el("p", "", "נשאר פחות מחודש עד התאריך, ולכן אי אפשר לחשב חיסכון חודשי. אפשר לבחור תאריך של לפחות חודש מהיום."));
  } else {
    lines.push(el("p", "", "צריך לחסוך ", el("strong", "", money(a.required_monthly)), ` בכל חודש, במשך ${months(a.months)}.`));
    if (a.status === FEASIBLE) lines.push(el("p", "", "זה מתאים לתקציב שלכם, ויישארו עוד ", el("strong", "", money(a.monthly_remainder)), " בחודש."));
    else if (a.balance > 0) lines.push(el("p", "", "כרגע פנויים ", el("strong", "", money(a.balance)), " בחודש. בואו נראה מה אפשר להתאים."));
    else if (a.balance === 0) lines.push(el("p", "", "כרגע ההוצאות שוות להכנסה, אז לא נשאר סכום פנוי לחיסכון."));
    else lines.push(el("p", "", "כרגע ההוצאות גבוהות מההכנסה ב-", el("strong", "", money(-a.balance)), " בחודש."));
  }
  $("answer").replaceChildren(...lines);
}

function renderAlternatives(a, goal) {
  const cards = [];
  if (a.alt_a?.available) {
    cards.push(alternative("א. יותר זמן", [
      el("p", "", "אותו סכום, עד ", el("strong", "", showDate(a.alt_a.deadline)), ` (${months(a.alt_a.months)}).`),
      el("p", "", "חוסכים ", money(a.alt_a.required_monthly), " בחודש, ונשארים ", money(a.alt_a.monthly_remainder), "."),
      el("p", "muted", "היתרון: לא מוותרים על שום דבר בתקציב. המחיר: מגיעים ליעד מאוחר יותר."),
    ], { deadline: a.alt_a.deadline }, ["התאריך של היעד ישתנה מ-", showDate(goal.deadline), " ל-", showDate(a.alt_a.deadline), "."]));
  }
  if (a.alt_b?.available) {
    cards.push(alternative("ב. סכום יעד אחר", [
      el("p", "", "אותו תאריך, עם יעד של ", el("strong", "", money(a.alt_b.target)), "."),
      el("p", "", "חוסכים ", money(a.alt_b.required_monthly), " בחודש, שזה כל הסכום הפנוי."),
      el("p", "muted", "היתרון: מגיעים בזמן. המחיר: סכום קטן יותר, ובלי מרווח להפתעות."),
    ], { target: a.alt_b.target }, ["סכום היעד ישתנה מ-", money(goal.target), " ל-", money(a.alt_b.target), "."]));
  }
  if (a.alt_c?.available) {
    cards.push(alternative("ג. התאמת הוצאות גמישות", [
      el("p", "", "אותו יעד ואותו תאריך, אם מפנים עוד ", el("strong", "", money(a.alt_c.reduction_needed)), " בחודש."),
      el("p", "", "יש לכם ", money(a.alt_c.flexible_total), " בהוצאות גמישות. אתם בוחרים מה לשנות, ברשימת ההוצאות."),
      el("p", "muted", "היתרון: מגיעים ליעד המלא בזמן. המחיר: פחות כסף לדברים גמישים. הוצאות חיוניות לא משתנות."),
    ]));
  }
  if (!cards.length && a.alt_c) {
    cards.push(el("div", "card", el("p", "", "כדי להגיע ליעד הזה בזמן חסרים ", el("strong", "", money(a.alt_c.reduction_needed)),
      " בחודש. אפשר לנסות תאריך רחוק יותר, סכום אחר, או לעדכן את ההכנסה וההוצאות אם משהו השתנה.")));
  }
  $("alternative-list").replaceChildren(...cards);
  $("alternatives").hidden = !cards.length;
}

function alternative(title, content, change, question) {
  const card = el("article", "card alternative", el("h3", "", title), ...content);
  if (change) {
    const choose = el("button", "secondary", "בחירה באפשרות הזאת");
    choose.type = "button";
    choose.addEventListener("click", async () => {
      if (await confirmChange(question)) await save(choose, () => store.setGoal({ ...state.goal, ...change }), "היעד עודכן.") && fillGoalForm();
    });
    card.append(choose);
  }
  return card;
}

/** Ask before changing the goal. Closing the window with Escape counts as "no". */
function confirmChange(question) {
  const dialog = $("confirm");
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

function setUpForms() {
  const onSubmit = (id, handler) => $(id).addEventListener("submit", (event) => {
    event.preventDefault();
    handler(event.currentTarget, event.currentTarget.querySelector("button[type=submit]"));
  });

  onSubmit("income-form", (form, button) => {
    const income = parseAmount($("income").value);
    if (validate([[$("income"), income === null ? AMOUNT_HELP : ""]])) save(button, () => store.setIncome(income), "ההכנסה נשמרה.");
  });

  onSubmit("expense-form", async (form, button) => {
    const name = $("expense-name").value.trim(), amount = parseAmount($("expense-amount").value);
    if (!validate([[$("expense-name"), name ? "" : "צריך לתת שם להוצאה."],
      [$("expense-amount"), amount === null ? AMOUNT_HELP : ""]])) return;
    const kind = form.elements.kind.value;
    if (await save(button, () => store.addExpense({ name, amount, kind }), "ההוצאה נוספה.")) {
      $("expense-name").value = $("expense-amount").value = "";
      $("expense-name").focus();
    }
  });

  onSubmit("goal-form", (form, button) => {
    const name = $("goal-name").value.trim(), target = parseAmount($("goal-target").value);
    const initialSaved = parseAmount($("goal-saved").value.trim() || "0"), deadline = $("goal-deadline").value;
    if (validate([[$("goal-name"), name ? "" : "צריך לתת שם ליעד."],
      [$("goal-target"), target === null ? AMOUNT_HELP : target === 0 ? "היעד צריך להיות גדול מ-0." : ""],
      [$("goal-saved"), initialSaved === null ? AMOUNT_HELP : ""],
      [$("goal-deadline"), /^\d{4}-\d{2}-\d{2}$/.test(deadline) && deadline > today() ? "" : "צריך לבחור תאריך עתידי."]]))
      save(button, () => store.setGoal({ name, target, initialSaved, deadline }), "היעד נשמר.");
  });

  $("fill-example").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    if (await save(button, saveExample, "אלה נתוני דוגמה. אפשר לשנות או להסיר כל פרט.")) fillForms();
  });
}

/** An invented student budget (profile "dana" in tests/vectors.json), offered only when nothing is saved yet. */
async function saveExample() {
  await store.setIncome(400000);
  for (const [name, amount, kind] of [["שכר דירה וחשבונות", 180000, "essential"], ["אוכל וסופר", 80000, "essential"],
    ["תחבורה ציבורית", 25000, "essential"], ["קפה ומסעדות", 25000, "flexible"], ["מנויים וסטרימינג", 10000, "flexible"]])
    await store.addExpense({ name, amount, kind });
  await store.setGoal({ name: "מחשב נייד", target: 600000, initialSaved: 0, deadline: addMonths(today(), 6) });
}

export async function initPlan() {
  try {
    const auth = await getAuth();
    const user = auth ? await auth.getUser() : null;
    store = await getStore(auth);
    $("mode").textContent = user ? `הנתונים נשמרים בחשבון של ${user.username}.` : "מצב אורח: הנתונים נשמרים רק בדפדפן הזה.";
    await load();
  } catch (e) {
    say(e.message, "error"); // never fall back to guest data when an account can't be reached
    return;
  }
  setUpForms();
  fillForms();
  $("planner").hidden = false;
}
