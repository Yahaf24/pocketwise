// "Reward Yourself" (D20): after reaching the goal, ideas for a present that fits the free money.
// Choosing a present changes nothing. Money is recorded only when the user writes what they actually paid,
// as a one-time expense, so it never turns into a monthly one and never touches the savings.

import { t } from "./i18n.js";
import { formatMoney, parseAmount } from "./engine.js";

const CHOICE_KEY = "pocketwise.gift"; // which present was chosen for which goal, in this browser
const PAGE = 4; // ideas shown at a time
const AFTER_CELEBRATION_MS = 8200; // the celebration banner stays 8 seconds

// Free money (agorot) up to the first number -> a present up to the second one.
const TIERS = [[10000, 2000], [30000, 5000], [60000, 10000], [100000, 15000], [Infinity, 25000]];

/** How much to suggest spending: by the tier, and never more than the free money. All agorot. */
export function giftLimit(free) {
  if (free <= 0) return 0;
  return Math.min(free, TIERS.find(([upTo]) => free <= upTo)[1]);
}

const PAMPER = t("פינוק ורוגע"), FOOD = t("אוכל וקינוחים"), FASHION = t("אופנה וקניות"), FUN = t("חוויות ובילויים"),
  SMALL = t("מתנות קטנות"), FREE = t("בלי לשלם");

// [picture, name, category, rough price from, to] in shekels. The prices are estimates, not offers.
const PAID = [
  ["🍦", t("גלידה"), FOOD, 15, 30], ["📚", t("ספר"), SMALL, 30, 90], ["🧴", t("טיפוח"), PAMPER, 30, 120], ["🎬", t("קולנוע"), FUN, 35, 60],
  ["💎", t("תכשיט"), FASHION, 30, 200], ["☕", t("קפה ומאפה"), FOOD, 20, 40], ["💐", t("פרחים"), SMALL, 20, 80],
  ["🧖", t("סאונה"), PAMPER, 40, 90], ["🎳", t("באולינג"), FUN, 40, 80], ["👜", t("תיק"), FASHION, 50, 250],
  ["🍰", t("קינוח"), FOOD, 25, 50], ["🕯️", t("נר ריחני"), SMALL, 15, 60], ["🛁", t("ג'קוזי"), PAMPER, 100, 250], ["🥾", t("טיול"), FUN, 50, 300],
  ["👖", t("מכנסיים"), FASHION, 60, 200], ["🍝", t("ארוחה במסעדה"), FOOD, 70, 200], ["🪴", t("עציץ"), SMALL, 15, 60],
  ["💆", t("עיסוי"), PAMPER, 150, 300], ["🎨", t("סדנה"), FUN, 80, 250], ["🌸", t("בושם"), FASHION, 80, 300],
  ["♨️", t("יום ספא"), PAMPER, 150, 350], ["👟", t("נעליים"), FASHION, 120, 400], ["🧥", t("ג'קט"), FASHION, 120, 400],
];
const NO_COST = [
  ["🌳", t("טיול בטבע")], ["🛀", t("אמבטיה מפנקת בבית")], ["🍿", t("ערב סרט בבית")], ["📖", t("ספר מהספרייה")],
  ["🌅", t("שקיעה עם חברים")], ["📵", t("שעה של שקט בלי טלפון")], ["🎧", t("פלייליסט אהוב וריקוד")], ["😴", t("שנת צהריים בלי אשמה")],
].map(([picture, name]) => [picture, name, FREE, 0, 0]);

/** A present that costs nothing: there is no payment to ask about. */
export const isFree = (name) => NO_COST.some(([, free]) => free === name);

/** The ideas that fit: those whose lowest price is within the limit, or the free ones. */
export function giftsFor(limit) {
  const fit = PAID.filter(([, , , from]) => from * 100 <= limit);
  return fit.length ? fit : NO_COST;
}

function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

function button(className, text, onClick) {
  const node = el("button", className, text);
  node.type = "button";
  node.addEventListener("click", onClick);
  return node;
}

function priceRange(from, to) {
  if (!to) return t("ללא עלות");
  const node = el("bdi", "", `₪${from}–${to}`);
  node.dir = "ltr";
  return node;
}

const readChoice = () => {
  try { return JSON.parse(localStorage.getItem(CHOICE_KEY)) ?? {}; } catch { return {}; }
};
const writeChoice = (value) => {
  try { localStorage.setItem(CHOICE_KEY, JSON.stringify(value)); } catch { /* it just isn't remembered */ }
};

/**
 * `boxes` are the cards on the home and goal screens, `dialog` the window, and record(gift, button) saves a
 * one-time expense { id, name, amount, date } and returns true when it worked.
 * Returns update({ achieved, goal, free }), to call after every change.
 */
export function setUpGift({ boxes, dialog, record, today }) {
  let state = { achieved: false }, wasAchieved = null, page = 0, picked = null, timer = null;

  const choice = () => {
    const saved = readChoice();
    return saved.goal === state.goal ? saved : {};
  };
  const remember = (changes) => { writeChoice({ goal: state.goal, ...changes }); drawCards(); };

  function open() {
    if (!state.achieved || dialog.open) return;
    page = 0;
    picked = null;
    if (choice().name) drawPayment(); else drawIdeas();
    dialog.showModal();
  }

  function drawIdeas() {
    const limit = giftLimit(state.free), ideas = giftsFor(limit);
    const shown = Array.from({ length: Math.min(PAGE, ideas.length) }, (_, i) => ideas[(page * PAGE + i) % ideas.length]);
    const chosen = button("primary", t("בחרתי מתנה לעצמי"), () => { remember({ name: picked }); drawPayment(); });
    chosen.disabled = !shown.some(([, name]) => name === picked);
    const tiles = shown.map(([picture, name, category, from, to]) => {
      const tile = button("gift-tile", "", () => {
        picked = name;
        for (const other of tiles) other.setAttribute("aria-pressed", String(other === tile));
        chosen.disabled = false;
      });
      tile.setAttribute("aria-pressed", String(name === picked));
      const art = el("span", "gift-picture", picture);
      art.setAttribute("aria-hidden", "true");
      tile.append(art, el("strong", "", name), el("small", "", category), el("span", "gift-price", priceRange(from, to)));
      return tile;
    });
    const budget = limit
      ? el("p", "gift-budget", t("תקציב מומלץ למתנה: עד {amount}", { amount: formatMoney(limit) }))
      : el("p", "gift-budget", t("כרגע אין כסף פנוי, אז הנה פינוקים שלא עולים כלום."));
    dialog.replaceChildren(
      el("div", "gift-head", el("span", "gift-big", "🎁"), el("h2", "", t("כל הכבוד! הגעת ליעד שלך!"))),
      el("p", "", t("ההתמדה והמאמץ שלך השתלמו. מה דעתך להעניק לעצמך מתנה קטנה?")),
      budget,
      el("div", "gift-grid", ...tiles),
      el("p", "muted", limit ? t("המחירים הם הערכה בלבד. בחרו אפשרות שנכנסת בתקציב.") : t("בחרו מה שעושה לכם טוב.")),
      el("div", "buttons", chosen,
        ...(ideas.length > PAGE ? [button("secondary", t("הצג לי הצעות נוספות"), () => { page += 1; drawIdeas(); })] : []),
        button("secondary", t("אני מעדיף להמשיך לחסוך"), () => { remember({ declined: true }); dialog.close(); })),
    );
  }

  /** Nothing to pay, so nothing to record: just remember the choice. */
  function enjoy(name) {
    remember({ enjoyed: name });
    dialog.close();
  }

  function drawPayment() {
    const { name } = choice();
    if (isFree(name)) {
      dialog.replaceChildren(el("div", "gift-head", el("span", "gift-big", "🎉"), el("h2", "", t("בחרתם: {name}", { name }))),
        el("p", "", t("תיהנו! זה לא עולה כלום, אז אין מה לתעד.")),
        el("div", "buttons", button("primary", t("מעולה, תודה"), () => enjoy(name)),
          button("secondary", t("לבחור מתנה אחרת"), () => { remember({}); drawIdeas(); })));
      return;
    }
    const id = crypto.randomUUID(); // made once, so a double click is recorded once
    const input = el("input", "");
    input.inputMode = "decimal";
    input.dir = "ltr";
    input.autocomplete = "off";
    const error = el("span", "field-error");
    error.setAttribute("role", "alert");
    const save = el("button", "primary", t("לתעד כהוצאה"));
    save.type = "submit";
    const form = el("form", "stack-small",
      el("label", "", t("כמה שילמתם בפועל?"), input, error), el("div", "buttons", save,
        button("secondary", t("עוד לא קניתי"), () => dialog.close()),
        button("secondary", t("לבחור מתנה אחרת"), () => { remember({}); drawIdeas(); })));
    form.noValidate = true;
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const amount = parseAmount(input.value);
      error.textContent = amount === null ? t("צריך למלא סכום, למשל 1200 או 49.90.") : "";
      if (amount === null) return input.focus();
      if (amount === 0) return enjoy(name); // it cost nothing after all
      if (await record({ id, name, amount, date: today() }, save)) {
        remember({ recorded: true });
        dialog.close();
      }
    });
    dialog.replaceChildren(el("div", "gift-head", el("span", "gift-big", "🎉"), el("h2", "", t("בחרתם: {name}", { name }))),
      el("p", "", t("תיהנו! שום כסף לא יורד עד שתכתבו כמה שילמתם. אם זה לא עלה כלום, כתבו 0.")), form);
  }

  function drawCards() {
    const saved = state.achieved ? choice() : {};
    for (const box of boxes) {
      box.hidden = !state.achieved;
      if (!state.achieved) continue;
      const done = saved.recorded || saved.declined || saved.enjoyed;
      const text = saved.recorded ? t("המתנה תועדה. מגיע לכם! ❤️")
        : saved.enjoyed ? t("בחרתם: {name}. תיהנו! ❤️", { name: saved.enjoyed })
        : saved.declined ? t("בחרתם להמשיך לחסוך. כל הכבוד על ההתמדה!")
        : saved.name ? t("בחרתם: {name}", { name: saved.name })
        : t("מה דעתך להעניק לעצמך מתנה קטנה?");
      const action = saved.name ? (isFree(saved.name) ? t("לראות את הבחירה") : t("לתעד כמה שילמתי"))
        : done ? t("לראות הצעות שוב") : t("לבחור מתנה");
      box.replaceChildren(el("h2", "", t("מגיע לך להתפנק! 🎁")), el("p", "", text),
        button("primary", action, () => { if (done) writeChoice({}); open(); drawCards(); }));
    }
  }

  return function update(next) {
    state = next;
    drawCards();
    if (next.achieved && wasAchieved === false && !choice().name) { // just reached: after the celebration
      clearTimeout(timer);
      timer = setTimeout(open, AFTER_CELEBRATION_MS);
    }
    if (!next.achieved) clearTimeout(timer);
    wasAchieved = next.achieved;
  };
}
