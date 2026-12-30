// The alerts card on the home screen (D30). Closing an alert is remembered in this browser only.

import { buildAlerts } from "./alerts-data.js";
import { sentence } from "./category-chart.js";
import { formatMoney } from "./engine.js";
import { t } from "./i18n.js";

const KEY = "pocketwise.alerts.closed.v1";

const closed = () => {
  try { return JSON.parse(localStorage.getItem(KEY)) ?? []; } catch { return []; }
};
const close = (id) => {
  try { localStorage.setItem(KEY, JSON.stringify([...closed(), id].slice(-200))); } catch { /* shown again next time */ }
};

const TEXT = {
  month: (a) => t("החודש ההוצאות גבוהות מההכנסה ב-{amount}.", { amount: formatMoney(a.amount) }),
  category: (a) => sentence(a.row),
  bill: (a) => {
    const values = { name: a.name, amount: formatMoney(a.amount), days: a.days };
    return a.days === 0 ? t("היום התשלום על {name}: {amount}.", values)
      : a.days === 1 ? t("מחר התשלום על {name}: {amount}.", values)
      : t("בעוד {days} ימים התשלום על {name}: {amount}.", values);
  },
  goal: (a) => (a.milestone === 100 ? t("הגעתם ליעד {name}. כל הכבוד! 🎉", { name: a.name })
    : t("עברתם {percent} מהיעד {name}. ממשיכים יפה!", { percent: `${a.milestone}%`, name: a.name })),
  update: () => t("לא נרשמה הוצאה חד-פעמית בשבוע האחרון. אם הייתה, כדאי להוסיף אותה."),
};

/** `box` is the card, `list` its alerts. `data` is what buildAlerts() takes. */
export function renderAlerts(box, list, data, today) {
  const hidden = new Set(closed());
  const alerts = buildAlerts(data, today).filter((a) => !hidden.has(a.id));
  box.hidden = !alerts.length;
  list.replaceChildren(...alerts.map((alert) => {
    const row = document.createElement("div"), text = document.createElement("p"), button = document.createElement("button");
    row.className = `alert alert-${alert.type}`;
    text.textContent = TEXT[alert.type](alert);
    button.type = "button";
    button.className = "secondary";
    button.textContent = t("הבנתי");
    button.addEventListener("click", () => {
      close(alert.id);
      row.remove();
      box.hidden = !list.children.length;
    });
    row.append(text, button);
    return row;
  }));
}
