// The saving challenges screen (D25). Joining, checking in and finishing only write to the challenges themselves:
// the budget and the expenses are never changed from here.

import { locale, t } from "./i18n.js";
import { formatMoney, monthlySummary, parseAmount } from "./engine.js";
import { allGoals } from "./goals-data.js";
import { moneyRain } from "./money-rain.js";
import { STREAK, TYPES, badges, progress, suggest } from "./challenges-data.js";

const $ = (id) => document.getElementById(id);
const PERIODS = { week: t("אתגר שבועי"), month: t("אתגר חודשי") };
const KINDS = {
  save: ["🐷", t("חיסכון של סכום"), t("מוסיפים לחיסכון את הסכום שבחרתם."), t("כמה לחסוך?")],
  flex: ["✂️", t("פחות הוצאות גמישות"), t("נשארים עד הסכום שבחרתם בהוצאות גמישות חד-פעמיות."), t("עד כמה להוציא?")],
  count: ["🛍️", t("פחות קניות לא חיוניות"), t("לא עוברים את מספר הקניות הגמישות שבחרתם."), t("עד כמה קניות?")],
  streak: ["📒", t("שבעה ימים של רישום"), t("רושמים שבעה ימים ברצף: הוצאה חד-פעמית, או סימון שלא הוצאתם. יש שבועיים להשלים."), ""],
  check: ["✨", t("סימון יומי"), t("מסמנים בכל יום שבו עמדתם באתגר."), t("בכמה ימים?")],
};
const BADGES = {
  first: ["🌱", t("צעד ראשון"), t("אתגר ראשון הושלם")], save: ["🐷", t("חסכנים"), t("אתגר חיסכון הושלם")],
  flex: ["✂️", t("בשליטה"), t("אתגר הוצאות גמישות הושלם")], count: ["🧘", t("קנייה מחושבת"), t("אתגר קניות הושלם")],
  streak: ["📒", t("רצף של שבוע"), t("שבעה ימי רישום ברצף")], personal: ["✨", t("בדרך שלי"), t("אתגר אישי הושלם")],
  three: ["🏅", t("שלישייה"), t("שלושה אתגרים הושלמו")], ten: ["🏆", t("אלופים"), t("עשרה אתגרים הושלמו")],
};
const money = (agorot) => formatMoney(agorot);
const showDate = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(locale, { day: "numeric", month: "long", timeZone: "UTC" });
const isMoney = (type) => type === "save" || type === "flex";

function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

function button(className, text, onClick) {
  const node = el("button", className, text);
  node.type = "button";
  node.addEventListener("click", () => onClick(node));
  return node;
}

/** One line that says where the user stands. */
function standing(c, p) {
  if (c.type === "save") return t("נחסכו {current} מתוך {target}", { current: money(p.current), target: money(c.target) });
  if (c.type === "flex") return t("הוצאתם {current} מתוך עד {target}", { current: money(p.current), target: money(c.target) });
  if (c.type === "count") return t("{current} קניות מתוך עד {target}", { current: p.current, target: c.target });
  if (c.type === "streak") return t("הרצף הארוך: {current} מתוך {target} ימים", { current: p.current, target: c.target });
  return t("סומנו {current} מתוך {target} ימים", { current: p.current, target: c.target });
}

/**
 * `getState` is the loaded budget, `store`, `save`, `confirmChange` and `say` come from plan.js.
 * Returns render(), to call after every change.
 */
export function setUpChallenges({ getState, today, store, save, confirmChange, say }) {
  const finishing = new Set();
  let draft = null; // { id, type, period, own } while the window is open

  const data = () => {
    const state = getState();
    return { oneTime: state.gifts, savings: allGoals(state).flatMap((g) => g.contributions),
      balance: monthlySummary(state.income, state.expenses).balance };
  };
  const title = (c) => c.name || KINDS[c.type][1];

  /** Keep the day it was finished, once, and celebrate. */
  async function finish(challenge) {
    if (finishing.has(challenge.id)) return;
    finishing.add(challenge.id);
    try {
      const done = { ...challenge, completedOn: today() };
      await store().saveChallenge(done);
      Object.assign(challenge, done);
      render();
      moneyRain({ pieces: 40 });
      // After the message of the save that led here, so this one is what stays on the screen.
      setTimeout(() => say(t("כל הכבוד! השלמתם את האתגר „{name}” וקיבלתם תג 🎉", { name: title(done) })));
    } catch {
      /* tried again the next time the screen is drawn */
    } finally {
      finishing.delete(challenge.id);
    }
  }

  function card(c, p) {
    const bar = el("div", "challenge-bar", el("span"));
    bar.setAttribute("role", "progressbar");
    bar.setAttribute("aria-label", title(c));
    bar.setAttribute("aria-valuemin", "0");
    bar.setAttribute("aria-valuemax", "100");
    bar.setAttribute("aria-valuenow", String(p.percent));
    bar.firstChild.style.width = `${p.percent}%`;
    const picture = el("span", "challenge-picture", KINDS[c.type][0]);
    picture.setAttribute("aria-hidden", "true");
    const left = p.daysLeft === 1 ? t("היום האחרון") : t("נשארו {n} ימים", { n: p.daysLeft });
    const actions = el("div", "buttons");
    if (c.type === "check" || c.type === "streak") {
      const mark = c.type === "streak" ? t("היום לא הוצאתי") : t("עמדתי בזה היום");
      const check = button("primary", p.checkedToday ? t("סומן להיום ✓") : mark, (node) =>
        save(node, () => store().saveChallenge({ ...c, checkins: [...c.checkins, today()] }), t("סומן. ממשיכים!")));
      check.disabled = p.checkedToday;
      actions.append(check);
    }
    actions.append(button("secondary", t("לעזוב את האתגר"), async (node) => {
      if (await confirmChange(t("לעזוב את האתגר?"), t("כן, לעזוב"), [title(c)]))
        save(node, () => store().removeChallenge(c.id), t("האתגר הוסר."));
    }));
    return el("li", `challenge ${c.type}`,
      el("div", "challenge-head", picture, el("div", "", el("strong", "", title(c)), el("small", "", PERIODS[c.period])),
        el("bdi", "challenge-percent", `${p.percent}%`)),
      bar, el("p", "", standing(c, p)),
      el("p", "muted", t("התחיל ב-{date}", { date: showDate(c.start) }), " · ", left), actions);
  }

  function finished(c, p) {
    const text = p.status === "done" ? t("הושלם ב-{date}", { date: showDate(c.completedOn ?? p.end) })
      : t("הפעם לא יצא, וזה בסדר. אפשר לנסות שוב.");
    const remove = button("secondary", t("להסיר"), async (node) => {
      if (await confirmChange(t("להסיר את האתגר?"), t("כן, להסיר"), [title(c), " ", t("אם קיבלתם עליו תג, ייתכן שהוא יוסר.")]))
        save(node, () => store().removeChallenge(c.id), t("האתגר הוסר."));
    });
    return el("li", "", el("span", "name", title(c), el("small", "", text)), remove);
  }

  function open(type, period, own = false) {
    draft = { id: crypto.randomUUID(), type, period, own };
    $("challenge-status").textContent = "";
    $("challenge-own").hidden = !own;
    $("challenge-name").value = "";
    $("challenge-type").value = type;
    $("challenge-period").value = period;
    fill();
    $("challenge-dialog").showModal();
  }

  /** The window follows the chosen kind and period. */
  function fill() {
    const { type, period } = draft, { target, max } = suggest(type, period, data(), today());
    $("challenge-title").textContent = draft.own ? t("אתגר אישי") : KINDS[type][1];
    $("challenge-text").textContent = KINDS[type][2];
    $("challenge-target-label").textContent = KINDS[type][3];
    $("challenge-target-field").hidden = type === "streak";
    $("challenge-target").value = isMoney(type) ? target / 100 || "" : target;
    $("challenge-hint").textContent = type !== "save" ? ""
      : max ? t("לפי התקציב שלכם, עד {amount} בתקופה הזו.", { amount: money(max) })
      : t("כרגע אין כסף פנוי, אז לא כדאי אתגר חיסכון. צרכים בסיסיים קודמים.");
  }

  function submit(event) {
    event.preventDefault();
    const { id, type, period, own } = draft;
    const name = own ? $("challenge-name").value.trim() : null;
    const { max } = suggest(type, period, data(), today());
    const typed = $("challenge-target").value.trim();
    const target = type === "streak" ? STREAK : isMoney(type) ? parseAmount(typed) : /^\d+$/.test(typed) ? Number(typed) : null;
    const problem = own && !name ? t("צריך לתת שם לאתגר.")
      : type === "save" && !max ? t("כרגע אין כסף פנוי, אז לא כדאי אתגר חיסכון. צרכים בסיסיים קודמים.")
      : !target ? t("צריך למלא מספר גדול מ-0.")
      : target <= max ? ""
      : type === "save" ? t("זה יותר מהכסף הפנוי. לא מוותרים על צרכים בסיסיים בשביל אתגר. אפשר עד {amount}.", { amount: money(max) })
      : t("אפשר עד {amount}.", { amount: max });
    $("challenge-status").textContent = problem;
    if (problem) return;
    const challenge = { id, type, period, name, target, start: today(), completedOn: null, checkins: [] };
    save($("challenge-save"), () => store().saveChallenge(challenge), t("הצטרפתם לאתגר. בהצלחה!"),
      (text) => { $("challenge-status").textContent = text; }).then((ok) => ok && $("challenge-dialog").close());
  }

  $("challenge-type").replaceChildren(...TYPES.map((type) => new Option(KINDS[type][1], type)));
  $("challenge-type").addEventListener("change", (event) => { draft.type = event.currentTarget.value; fill(); });
  $("challenge-period").addEventListener("change", (event) => { draft.period = event.currentTarget.value; fill(); });
  $("challenge-form").addEventListener("submit", submit);
  $("challenge-cancel").addEventListener("click", () => $("challenge-dialog").close());
  $("new-challenge").addEventListener("click", () => open("check", "week", true));
  for (const [period, list, types] of [["week", "challenges-week", ["save", "flex", "count", "streak"]],
    ["month", "challenges-month", ["save", "flex", "count"]]]) {
    $(list).replaceChildren(...types.map((type) => {
      const picture = el("span", "challenge-picture", KINDS[type][0]);
      picture.setAttribute("aria-hidden", "true");
      return el("li", `challenge ${type}`, el("div", "challenge-head", picture, el("strong", "", KINDS[type][1])),
        el("p", "muted", KINDS[type][2]), button("secondary", t("להצטרף"), () => open(type, period)));
    }));
  }

  function render() {
    const challenges = getState().challenges ?? [], now = data(), day = today();
    const rows = challenges.map((c) => [c, progress(c, now, day)]);
    const active = rows.filter(([, p]) => p.status === "active"), ended = rows.filter(([, p]) => p.status !== "active");
    $("challenges-active").replaceChildren(...active.map(([c, p]) => card(c, p)));
    $("challenges-empty").hidden = active.length > 0;
    $("challenges-ended-box").hidden = !ended.length;
    $("challenges-ended").replaceChildren(...ended.reverse().map(([c, p]) => finished(c, p)));
    const all = badges(challenges);
    $("badges-count").textContent = t("{n} מתוך {total} תגים", { n: all.filter((b) => b.earned).length, total: all.length });
    $("badges").replaceChildren(...all.map(({ id, earned }) => {
      const [picture, name, how] = BADGES[id];
      const art = el("span", "badge-picture", picture);
      art.setAttribute("aria-hidden", "true");
      return el("li", earned ? "badge earned" : "badge", art, el("strong", "", name), el("small", "", how),
        el("small", "", earned ? showDate(earned) : t("עוד לא")));
    }));
    for (const [c, p] of rows) if (p.status === "done" && !c.completedOn) finish(c);
  }
  return render;
}
