// The screens of "is it worth buying?" with its price simulator, and of the wishlist (D24).
// Checking a price or keeping a wish changes nothing in the budget. Recording a purchase asks first.

import { locale, t } from "./i18n.js";
import { formatMoney, parseAmount } from "./engine.js";
import { CATEGORIES, categoryName, categoryTile } from "./category-chart.js";
import { allGoals } from "./goals-data.js";
import { checkPurchase, sortWishes, spentFromFree } from "./wishlist-data.js";

const $ = (id) => document.getElementById(id);
const IMAGE_MAX = 24_000; // characters: a small picture, so it fits one request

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
function button(text, className, action, label) {
  const node = el("button", className, text);
  node.type = "button";
  if (label) node.setAttribute("aria-label", label);
  node.addEventListener("click", () => action(node));
  return node;
}
const showDate = (iso) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString(locale, { month: "long", year: "numeric", timeZone: "UTC" });
const monthsText = (n) => (n === 1 ? t("בעוד חודש בערך") : n === 2 ? t("בעוד חודשיים בערך") : t("בעוד {n} חודשים בערך", { n }));
const delayText = (n) => (n === null ? t("אי אפשר לחשב") : n === 0 ? t("לא נדחה") : n === 1 ? t("דחייה של חודש בערך")
  : n === 2 ? t("דחייה של חודשיים בערך") : t("דחייה של {n} חודשים בערך", { n }));

const VERDICTS = {
  green: [t("ירוק: זה מתאים לתקציב"), t("הרכישה נכנסת בכסף הפנוי, וההוצאות והחיסכון ממשיכים כרגיל.")],
  orange: [t("כתום: אפשרי, אבל על חשבון החיסכון"), t("ההוצאות מכוסות, אבל חלק מהכסף שמיועד לחיסכון ישמש לרכישה.")],
  red: [t("אדום: כרגע כדאי לחכות"), t("הרכישה הייתה נוגעת בכסף של הוצאות החודש או בחיסכון שכבר הופרש. אפשר לבחור מועד או מחיר אחר.")],
};

/** Make a small JPEG of the chosen picture, or null when it can't be made small enough. */
async function shrink(file) {
  const image = await createImageBitmap(file);
  for (const [side, quality] of [[200, 0.75], [160, 0.6], [110, 0.5]]) {
    const scale = Math.min(1, side / Math.max(image.width, image.height));
    const canvas = el("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL("image/jpeg", quality);
    if (data.length <= IMAGE_MAX) return data;
  }
  return null;
}

/**
 * `budget()` is the budget as advise() takes it, without the one-time expenses. `store`, `save` and
 * `confirmChange` come from plan.js, `newGoal(values)` opens the goal window. Returns render().
 */
export function setUpWishlist({ getState, budget, today, store, save, confirmChange, newGoal }) {
  let checking = null; // { id, name, category }: one id per check, so it can't be recorded twice
  let editing = null, picture = null;

  const goalsNow = () => allGoals(getState());
  const check = (price) => {
    const state = getState(), goals = goalsNow();
    return checkPurchase(price, { ...budget(), spentOnce: spentFromFree(state.gifts, goals, today()) }, goals, today(),
      state.onPlan ? state.plan.monthly : null);
  };

  function options(select, value) {
    select.replaceChildren(...CATEGORIES.filter(([id, , , , hidden]) => !hidden || id === value)
      .map(([id]) => Object.assign(el("option", "", categoryName(id)), { value: id })));
    select.value = value;
  }

  /** Record a purchase as a one-time expense, only after the user confirms. A goal made for it moves to the archive. */
  async function buy(node, item) {
    const goal = goalsNow().find((g) => g.id === item.id && !g.archived);
    const question = [money(item.price), t(" יירשמו היום כהוצאה חד-פעמית: {name}.", { name: item.name }),
      ...(goal ? [t(" יעד החיסכון של המוצר יעבור לארכיון.")] : [])];
    if (!await confirmChange(t("לרשום את הרכישה?"), t("כן, לרשום"), question)) return false;
    return save(node, async () => {
      await store().addGift({ id: item.id, name: item.name, amount: item.price, date: today(), category: item.category, kind: "flexible" });
      if (goal) await store().saveGoal({ ...goal, archived: true });
    }, t("הרכישה נרשמה כהוצאה."));
  }

  function openWish(wish, values = {}) {
    editing = wish ?? { id: crypto.randomUUID(), name: "", price: 0, category: "other", priority: 2, notify: true, image: null, ...values };
    picture = editing.image;
    $("wish-title").textContent = wish ? t("עריכת מוצר") : t("מוצר חדש");
    $("wish-name").value = editing.name;
    $("wish-price").value = editing.price ? editing.price / 100 : "";
    options($("wish-category"), editing.category);
    $("wish-priority").value = editing.priority;
    $("wish-notify").checked = editing.notify;
    $("wish-image").value = "";
    $("wish-status").textContent = "";
    drawPreview();
    $("wish-dialog").showModal();
  }
  function drawPreview() {
    $("wish-preview").hidden = $("wish-image-remove").hidden = !picture;
    if (picture) $("wish-preview").src = picture;
  }

  function verdict(result) {
    if (!result.colour) return el("p", "notice", t("כדי לבדוק צריך להזין קודם את ההכנסה החודשית."));
    const [title, text] = VERDICTS[result.colour];
    return el("div", `verdict ${result.colour}`, el("h3", "", title), el("p", "", text));
  }

  function drawCheck() {
    const price = parseAmount($("purchase-price").value);
    $("purchase-sim").hidden = !checking || !price;
    if (!checking || !price) { $("purchase-result").replaceChildren(); return; }
    const result = check(price);
    const rows = [[t("הכנסות בחודש"), result.income], [t("הוצאות בחודש"), result.spent], [t("מתוכן חיוניות"), result.essential],
      [t("לחיסכון החודש"), result.saving], ...(result.once ? [[t("הוצאות חד-פעמיות החודש"), result.once]] : []),
      [t("יתרה זמינה לפני הרכישה"), result.before], [t("יתרה זמינה אחרי הרכישה"), result.after]];
    const numbers = el("dl", "", ...rows.flatMap(([label, value]) => [el("dt", "", label), el("dd", value < 0 ? "minus" : "", money(value))]));
    const goals = result.impact.length ? [el("h4", "", t("השפעה על יעדי החיסכון, לפי סדר העדיפויות")),
      el("ul", "impact", ...result.impact.map(({ goal, delay }) => el("li", delay ? "late" : "",
        el("span", "", goal.name), el("strong", "", delayText(delay))))),
      ...(result.short ? [el("p", "muted", t("ההנחה: מה שחסר לרכישה יורד קודם מהיעד בעדיפות הנמוכה ביותר."))] : [])] : [];

    const ideas = [];
    if (result.colour && result.colour !== "green") {
      ideas.push(el("li", "", result.months === null ? t("להמתין: כרגע אין סכום פנוי, אז אי אפשר להעריך מתי.")
        : t("להמתין: {when} זה יתאים בלי לגעת בחיסכון ({date}).", { when: monthsText(result.months), date: showDate(result.date) })));
      if (result.before > 0) ideas.push(el("li", "", t("לבחור מוצר זול יותר, עד {amount}.", { amount: formatMoney(result.before) }),
        button(t("לבדוק את המחיר הזה"), "secondary", () => { $("purchase-price").value = result.before / 100; syncSlider(); drawCheck(); })));
      ideas.push(el("li", "", t("ליצור חיסכון ייעודי לרכישה הזאת."),
        button(t("להפוך ליעד חיסכון"), "secondary", () => newGoal({ id: checking.id, name: checking.name, target: price }))));
    }
    const item = { ...checking, price };
    const bought = getState().gifts.some((g) => g.id === checking.id);
    $("purchase-result").replaceChildren(verdict(result), numbers, ...goals,
      ...(ideas.length ? [el("h4", "", t("אפשרויות אחרות")), el("ul", "ideas", ...ideas)] : []),
      el("p", "muted", t("זו רק הצעה לפי המספרים שהזנתם. ההחלטה תמיד שלכם.")),
      el("div", "buttons",
        button(t("להוסיף לרשימת המשאלות"), "secondary", () => openWish(null, { name: checking.name, price, category: checking.category })),
        bought ? el("p", "", t("הרכישה כבר נרשמה.")) : button(t("קניתי, לרשום כהוצאה"), "secondary", (node) => buy(node, item))));
  }

  function syncSlider() {
    const price = parseAmount($("purchase-price").value) ?? 0, slider = $("purchase-slider");
    slider.max = Math.ceil(Math.max(price * 2, budget().income, 10000) / 100);
    slider.value = price / 100;
  }

  $("purchase-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const name = $("purchase-name").value.trim(), price = parseAmount($("purchase-price").value);
    $("purchase-error").textContent = !name || !price ? t("צריך לכתוב מה רוצים לקנות וכמה זה עולה.") : "";
    if ($("purchase-error").textContent) return;
    checking = { id: crypto.randomUUID(), name, category: $("purchase-category").value };
    syncSlider();
    drawCheck();
  });
  $("purchase-price").addEventListener("input", () => { if (checking) { syncSlider(); drawCheck(); } });
  $("purchase-name").addEventListener("input", () => { checking = null; drawCheck(); });
  $("purchase-category").addEventListener("change", () => { if (checking) checking.category = $("purchase-category").value; });
  $("purchase-slider").addEventListener("input", () => { $("purchase-price").value = $("purchase-slider").value; drawCheck(); });

  $("new-wish").addEventListener("click", () => openWish(null));
  $("wish-cancel").addEventListener("click", () => $("wish-dialog").close());
  $("wish-image-remove").addEventListener("click", () => { picture = null; $("wish-image").value = ""; drawPreview(); });
  $("wish-image").addEventListener("change", async () => {
    const file = $("wish-image").files[0];
    if (!file) return;
    try { picture = await shrink(file); } catch { picture = null; }
    $("wish-status").textContent = picture ? "" : t("לא הצלחנו לקרוא את התמונה. אפשר לבחור תמונה אחרת.");
    drawPreview();
  });
  $("wish-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const name = $("wish-name").value.trim(), price = parseAmount($("wish-price").value);
    $("wish-status").textContent = !name || !price ? t("צריך לכתוב מה רוצים לקנות וכמה זה עולה.") : "";
    if ($("wish-status").textContent) return;
    const wish = { id: editing.id, name, price, category: $("wish-category").value, priority: Number($("wish-priority").value),
      notify: $("wish-notify").checked, image: picture };
    if (await save($("wish-form").querySelector("[type=submit]"), () => store().saveWish(wish), t("המוצר נשמר ברשימה."),
      (text) => { $("wish-status").textContent = text; })) $("wish-dialog").close();
  });

  function card(wish) {
    const result = check(wish.price), goal = goalsNow().find((g) => g.id === wish.id);
    const art = wish.image ? Object.assign(el("img", "wish-picture"), { src: wish.image, alt: "" }) : categoryTile(wish.category);
    const priority = [t("עדיפות גבוהה"), t("עדיפות בינונית"), t("עדיפות נמוכה")][wish.priority - 1];
    const node = el("li", "card wish-card", el("div", "goal-card-head", art,
      el("span", "name", el("strong", "", wish.name), el("small", "muted", categoryName(wish.category), " · ", priority)),
      el("strong", "goal-card-percent", money(wish.price))));
    if (wish.bought) node.append(el("p", "", t("נרכש ✔")));
    else if (result.colour) {
      node.append(el("p", `badge ${result.colour}`, VERDICTS[result.colour][0]));
      node.append(el("p", "muted", result.months === 0 ? t("התקציב מאפשר לרכוש עכשיו.")
        : result.months === null ? t("אין מספיק נתונים להערכת מועד: כרגע לא נשאר סכום פנוי.")
        : t("מועד משוער לרכישה: {date} ({when}).", { date: showDate(result.date), when: monthsText(result.months) })));
    } else node.append(el("p", "muted", t("כדי לבדוק צריך להזין קודם את ההכנסה החודשית.")));
    if (goal) node.append(el("p", "muted", goal.archived ? t("יעד החיסכון של המוצר בארכיון.") : t("יש לזה יעד חיסכון.")));
    node.append(el("div", "buttons goal-actions",
      ...(wish.bought ? [] : [button(t("קניתי, לרשום כהוצאה"), "primary", (b) => buy(b, wish))]),
      ...(wish.bought || goal ? [] : [button(t("להפוך ליעד חיסכון"), "secondary",
        () => newGoal({ id: wish.id, name: wish.name, target: wish.price }))]),
      button(t("עריכה"), "secondary", () => openWish(wish), t("עריכת {name}", { name: wish.name })),
      button(t("מחיקה"), "secondary", async (b) => {
        if (await confirmChange(t("למחוק מהרשימה?"), t("כן, למחוק"), [wish.name]))
          save(b, () => store().removeWish(wish.id), t("המוצר נמחק מהרשימה."));
      }, t("מחיקת {name}", { name: wish.name }))));
    return node;
  }

  return function render() {
    const state = getState();
    options($("purchase-category"), $("purchase-category").value || "other");
    drawCheck();
    const wishes = sortWishes(state.wishlist ?? [], state.gifts);
    $("wish-list").replaceChildren(...(wishes.length ? wishes.map(card)
      : [el("li", "card muted", t("הרשימה ריקה. אפשר להוסיף משהו שרוצים לקנות בעתיד."))]));
    const ready = wishes.filter((w) => w.notify && !w.bought && check(w.price).colour === "green");
    $("wish-alerts").hidden = !ready.length;
    $("wish-alerts-list").replaceChildren(...ready.map((w) =>
      el("p", "", t("התקציב מאפשר עכשיו: {name} ({amount}).", { name: w.name, amount: formatMoney(w.price) }))));
  };
}
