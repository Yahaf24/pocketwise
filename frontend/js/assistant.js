// The chat screen of PocketWise Assistant (D25). It only reads: nothing it says changes the budget, and the
// conversation is kept in this page only. The buttons under an answer open the screens where the user decides.

import { locale, t } from "./i18n.js";
import { formatMoney } from "./engine.js";
import { categoryName } from "./category-chart.js";
import { categoryIn, categorySpending, goalDates, monthly, overview, priceIn, purchaseAdvice, savingIdeas, savingPlan,
  struggles, topicOf, topSpending, weekly, wishAdvice } from "./assistant-data.js";

const $ = (id) => document.getElementById(id);
const money = (agorot) => formatMoney(agorot);
const date = (iso, day = true) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(locale,
  { ...(day && { day: "numeric" }), month: "long", year: "numeric", timeZone: "UTC" });

const QUESTIONS = [
  ["overview", t("מה המצב שלי החודש?")],
  ["top", t("על מה אני מוציא הכי הרבה?")],
  ["when", t("מתי אגיע ליעד?")],
  ["ideas", t("איפה אפשר לחסוך?")],
  ["struggles", t("למה קשה לי להגיע ליעדים?")],
  ["plan", t("תבנה לי תוכנית חיסכון")],
  ["wishes", t("מה מרשימת המשאלות כדאי לקנות?")],
  ["week", t("תובנות מהשבוע האחרון")],
  ["month", t("תובנות מהחודש")],
];
const LINKS = { home: t("לכלי בדיקת הרכישה"), budget: t("לתקציב"), goal: t("ליעדים"), wishlist: t("לרשימת המשאלות"), reports: t("לדוחות") };

const COLOURS = { green: t("ירוק"), orange: t("כתום"), red: t("אדום") };
const MEANING = { green: t("זה נכנס בכסף הפנוי החודש."), orange: t("ההוצאות מכוסות, אבל זה יבוא על חשבון החיסכון."),
  red: t("זה יגע בכסף שמיועד להוצאות החודשיות, או בחיסכון שכבר נרשם.") };

function goalDate(g) {
  if (g.type === "done") return t("{name}: כבר הגעתם ליעד. כל הכבוד!", { name: g.name });
  if (g.type === "deadline") return t("ליעד {name} נשאר פחות מחודש. כדאי לעדכן את התאריך.", { name: g.name });
  if (g.type === "unknown") return t("{name}: כרגע אין סכום חודשי ליעד הזה, ולכן אי אפשר להעריך מתי.", { name: g.name });
  const line = t("{name}: אם תפרישו {amount} בחודש, בערך ב{date}.", { name: g.name, amount: money(g.monthly), date: date(g.date, false) });
  return g.late ? `${line} ${t("התאריך שקבעתם הוא {date}.", { date: date(g.late) })}` : line;
}

function reason(r) {
  if (r.type === "noIncome") return t("עוד לא הוזנה הכנסה חודשית, ולכן אי אפשר לחשב כמה אפשר לחסוך.");
  if (r.type === "noBalance") return r.amount ? t("ההוצאות החודשיות גבוהות מההכנסה ב-{amount}.", { amount: money(r.amount) })
    : t("כל ההכנסה מכסה את ההוצאות, ולא נשאר סכום לחיסכון.");
  if (r.type === "short") return t("היעדים מבקשים {need} בחודש, ופנויים {balance}. חסרים {amount}.",
    { need: money(r.need), balance: money(r.balance), amount: money(r.amount) });
  if (r.type === "goalShort") return t("לפי סדר העדיפויות, ליעד {name} חסרים {amount} בחודש.", { name: r.name, amount: money(r.amount) });
  if (r.type === "deadline") return t("ליעד {name} נשאר פחות מחודש. כדאי לעדכן את התאריך.", { name: r.name });
  if (r.type === "once") return t("הוצאות חד-פעמיות החודש: {amount}.", { amount: money(r.amount) });
  if (r.type === "over") return t("בקטגוריה {name} ההוצאה גבוהה מהתקציב ב-{amount}.", { name: categoryName(r.id), amount: money(r.amount) });
  return t("עוד לא נרשם חיסכון החודש. גם סכום קטן הוא התחלה.");
}

function insight(i) {
  const amount = i.amount === undefined ? "" : money(i.amount), name = i.id ? categoryName(i.id) : "";
  if (i.type === "planReached") return t("הגעתם לסכום החודשי של התוכנית. כל הכבוד!");
  if (i.type === "planLeft") return t("נשארו {amount} כדי להגיע לסכום החודשי של התוכנית.", { amount });
  if (i.type === "saved") return t("החודש חסכתם {amount}. יופי!", { amount });
  if (i.type === "spentLessAll") return t("הוצאתם {amount} פחות מבחודש שעבר.", { amount });
  if (i.type === "spentLess") return t("בהוצאות החד-פעמיות הוצאתם {amount} פחות מבחודש שעבר.", { amount });
  if (i.type === "riseAll" || i.type === "rise") return t("בקטגוריה {name} ההוצאה עלתה ב-{amount} לעומת החודש שעבר.", { name, amount });
  if (i.type === "top") return t("הקטגוריה הגדולה ביותר: {name}, {amount} ({percent}%).", { name, amount, percent: i.percent });
  if (i.type === "over") return t("בקטגוריה {name} ההוצאה גבוהה מהתקציב ב-{amount}.", { name, amount });
  return t("הוצאות גמישות: {amount} ({percent}% מההוצאות).", { amount, percent: i.percent });
}

/** The answer to one topic: { lines, items, links }. `text` is the question, for a price or a category in it. */
export function answer(topic, state, budget, today, text = "") {
  if (topic === "top") {
    const list = topSpending(state, today);
    if (!list.length) return { lines: [t("עוד לא נרשמו הוצאות החודש.")], links: ["budget"] };
    return { lines: [t("לאן הולך הכסף החודש, כולל הוצאות קבועות וחד-פעמיות:")], items: list.map((c) =>
      t("{name}: {amount} ({percent}% מההוצאות)", { name: categoryName(c.id), amount: money(c.amount), percent: c.percent })),
    links: ["budget", "reports"] };
  }
  if (topic === "category") {
    const c = categorySpending(state, categoryIn(text), today);
    const lines = [t("בקטגוריה {name} יצאו החודש {amount}.", { name: categoryName(c.id), amount: money(c.amount) })];
    if (c.planned !== null) lines.push(c.amount > c.planned ? reason({ type: "over", id: c.id, amount: c.amount - c.planned })
      : t("בתקציב שתכננתם ({planned}) נשארו {left}.", { planned: money(c.planned), left: money(c.planned - c.amount) }));
    return { lines, links: ["budget", "reports"] };
  }
  if (topic === "when") {
    const list = goalDates(state, today);
    if (!list.length) return { lines: [t("עוד אין יעד חיסכון פעיל. אפשר להגדיר אחד, ואז אבדוק איתכם.")], links: ["goal"] };
    if (!state.income) return { lines: [t("כדי לנתח את המצב צריך קודם להזין את ההכנסה החודשית.")], links: ["budget"] };
    return { lines: [t("לפי מה שנחסך עד עכשיו ומה שפנוי בכל חודש:")], items: list.map(goalDate), links: ["goal"] };
  }
  if (topic === "buy") {
    if (!state.income) return { lines: [t("כדי לנתח את המצב צריך קודם להזין את ההכנסה החודשית.")], links: ["budget"] };
    const price = priceIn(text), p = purchaseAdvice(price, state, budget, today);
    return { lines: [t("בדקתי קנייה של {price}: {colour}.", { price: money(price), colour: COLOURS[p.colour] }), MEANING[p.colour]],
      items: [t("פנוי לפני הרכישה: {amount}", { amount: money(p.before) }), t("אחרי הרכישה: {amount}", { amount: money(p.after) }),
        ...(!p.short ? [] : p.date ? [t("בלי לגעת בחיסכון: בערך ב{date}", { date: date(p.date, false) })]
          : [t("אין מספיק נתונים להעריך מתי זה ייכנס בלי לגעת בחיסכון.")]),
        t("ההחלטה שלכם. בכלי הבדיקה שבעמוד הבית רואים גם את ההשפעה על כל יעד.")], links: ["home"] };
  }
  if (topic === "overview") {
    const o = overview(state, today);
    if (!o.income) return { lines: [t("כדי לנתח את המצב צריך קודם להזין את ההכנסה החודשית.")], links: ["budget"] };
    return { lines: [t("כך נראה החודש שלכם:")], items: [
      t("הכנסה: {amount}", { amount: money(o.income) }),
      t("הוצאות קבועות: {amount} (מתוכן גמישות: {flexible})", { amount: money(o.total_expenses), flexible: money(o.flexible) }),
      ...(o.once ? [t("הוצאות חד-פעמיות החודש: {amount}.", { amount: money(o.once) })] : []),
      ...(o.need ? [t("היעדים מבקשים {amount} בחודש.", { amount: money(o.need) })] : []),
      o.free >= 0 ? t("נשאר פנוי: {amount}", { amount: money(o.free) }) : t("חסרים החודש: {amount}", { amount: money(-o.free) }),
      t("נחסך החודש: {amount}", { amount: money(o.saved) })], links: ["budget", "reports"] };
  }
  if (topic === "ideas") {
    const s = savingIdeas(state, today);
    if (!s.flexible.length && !s.over.length)
      return { lines: [t("אין כרגע הוצאות גמישות רשומות, אז אין לי מה להציע לצמצם. הוצאות חיוניות אני לא מציע לשנות.")], links: ["budget"] };
    return { lines: [...(s.flexible.length ? [t("לדוגמה, צמצום של {percent}% בהוצאות הגמישות הגדולות יפנה {amount} בחודש:",
      { percent: s.percent, amount: money(s.total) })] : []), t("אתם מחליטים מה ואם לצמצם. הוצאות חיוניות אני לא מציע לשנות.")],
    items: [...s.flexible.map((e) => t("{name}: {amount} בחודש, אפשר לפנות {saving}", { name: e.name, amount: money(e.amount), saving: money(e.saving) })),
      ...s.over.map((o) => reason({ type: "over", ...o }))], links: ["budget"] };
  }
  if (topic === "struggles") {
    const s = struggles(state, today);
    if (!s.goals) return { lines: [t("עוד אין יעד חיסכון פעיל. אפשר להגדיר אחד, ואז אבדוק איתכם.")], links: ["goal"] };
    if (!s.reasons.length) return { lines: [t("לפי הנתונים, התקציב מתאים ליעדים שלכם. ממשיכים כך!")], links: ["goal"] };
    return { lines: [t("זה מה שאני רואה בנתונים. אף אחד לא מושלם, ויש מה לעשות:")], items: s.reasons.map(reason), links: ["goal", "budget"] };
  }
  if (topic === "plan") {
    const p = savingPlan(state, today);
    if (!p.rows.length) return { lines: [t("אין יעד פתוח לבנות לו תוכנית. אפשר להגדיר יעד חדש.")], links: ["goal"] };
    if (!state.income) return { lines: [t("כדי לנתח את המצב צריך קודם להזין את ההכנסה החודשית.")], links: ["budget"] };
    const items = p.rows.map((r) => [t("{name}: להפריש {amount} בחודש", { name: r.name, amount: money(r.allocated) }),
      ...(r.short ? [t("חסרים {amount}", { amount: money(r.short) })] : []),
      ...(r.later ? [t("אפשרות: תאריך {date}", { date: date(r.later) })] : []),
      ...(r.smaller ? [t("אפשרות: סכום של {amount}", { amount: money(r.smaller) })] : [])].join(" · "));
    const last = p.short ? t("כדי לעמוד בכל היעדים חסרים {amount} בחודש. יש לכם {flexible} בהוצאות גמישות.", { amount: money(p.short), flexible: money(p.flexible) })
      : t("כל היעדים נכנסים בתקציב, ויישארו {amount} בחודש.", { amount: money(p.free) });
    return { lines: [t("הצעה לתוכנית, לפי סדר העדיפויות שלכם:")], items: [...items, last,
      t("שום דבר לא השתנה. כדי לאשר שינוי, עברו למסך היעדים.")], links: ["goal"] };
  }
  if (topic === "wishes") {
    const list = wishAdvice(state, budget, today);
    if (!list.length) return { lines: [t("אין כרגע מוצרים ברשימת המשאלות."),
      t("אפשר גם לכתוב לי שאלה עם מחיר, למשל: אפשר לקנות טלפון ב-2000?")], links: ["wishlist", "home"] };
    return { lines: [t("בדקתי כל מוצר בפני עצמו:")], items: list.map((w) => !w.colour
      ? t("{name} ({price}): צריך קודם להזין הכנסה.", { name: w.name, price: money(w.price) })
      : w.months === 0 ? t("{name} ({price}): {colour}, אפשר עכשיו.", { name: w.name, price: money(w.price), colour: COLOURS[w.colour] })
        : w.months === null ? t("{name} ({price}): {colour}, ואין מספיק נתונים להעריך מתי.", { name: w.name, price: money(w.price), colour: COLOURS[w.colour] })
          : t("{name} ({price}): {colour}, בלי לגעת בחיסכון בערך ב{date}.", { name: w.name, price: money(w.price), colour: COLOURS[w.colour], date: date(w.date, false) })),
    links: ["wishlist"] };
  }
  if (topic === "week") {
    const w = weekly(state, today);
    if (!w.spent && !w.saved) return { lines: [t("בשבעת הימים האחרונים לא נרשמו הוצאות חד-פעמיות או חיסכון.")], links: ["reports"] };
    return { lines: [t("בשבעת הימים האחרונים (לפי מה שנרשם עם תאריך):")], items: [
      t("הוצאות חד-פעמיות: {amount}", { amount: money(w.spent) }),
      ...(w.spentBefore === null ? [] : [t("בשבעת הימים שלפניהם: {amount}", { amount: money(w.spentBefore) })]),
      t("חיסכון: {amount}", { amount: money(w.saved) }),
      ...(w.top ? [t("הקטגוריה הגדולה: {name}", { name: categoryName(w.top.id) })] : [])], links: ["reports"] };
  }
  if (topic === "month") {
    const list = monthly(state, today);
    if (!list.length) return { lines: [t("עוד אין מספיק נתונים לתובנות החודש.")], links: ["budget"] };
    return { lines: [t("תובנות מהחודש:")], items: list.map(insight), links: ["reports"] };
  }
  return { lines: [t("על זה אני עוד לא יודע לענות. אני יכול לענות על השאלות שמופיעות למטה.")] };
}

function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

/** `current()` returns { state, budget } as they are now. */
export function setUpAssistant({ current, today }) {
  const log = $("chat-log");
  if (!log) return;
  const hello = () => log.replaceChildren(el("li", "bot", el("p", "", t("היי! אני PocketWise Assistant. אפשר לבחור שאלה או לכתוב אחת."))));

  function ask(question, topic) {
    const { state, budget } = current();
    const { lines, items = [], links = [] } = answer(topic, state, budget, today(), question);
    const reply = el("li", "bot", ...lines.map((line) => el("p", "", line)));
    if (items.length) reply.append(el("ul", "", ...items.map((item) => el("li", "", item))));
    if (links.length) reply.append(el("div", "chat-links", ...links.map((view) => {
      const link = el("a", "button secondary", LINKS[view]);
      link.href = `#${view}`;
      return link;
    })));
    const mine = el("li", "me", el("p", "", question));
    log.append(mine, reply);
    mine.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  for (const [topic, text] of QUESTIONS) {
    const chip = el("button", "chip", text);
    chip.type = "button";
    chip.addEventListener("click", () => ask(text, topic));
    $("chat-questions").append(chip);
  }
  $("chat-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const text = $("chat-input").value.trim();
    if (!text) return;
    $("chat-input").value = "";
    ask(text, topicOf(text));
  });
  $("chat-clear").addEventListener("click", hello);
  hello();
}
