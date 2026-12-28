// The progress meter on the goal screen (D18). The amounts come from engine.js; this only shows them.
// The status ("on track", "you reached the goal") and the celebration stay with the goal light above it.

import { lang, locale, t } from "./i18n.js";
import { ALREADY_ACHIEVED, FEASIBLE, formatMoney } from "./engine.js";

/**
 * `a` is the assessment and `planMonthly` the confirmed plan's monthly amount while it is on track (else null).
 * monthly is what the user is set to save each month, and months how long the rest takes at that pace.
 * Both are null when there is no such amount, so no misleading estimate is shown.
 */
export function meterFacts(a, planMonthly = null) {
  const percent = Math.min(100, Math.floor((100 * a.saved) / a.target));
  const monthly = a.status === ALREADY_ACHIEVED ? null : planMonthly ?? (a.status === FEASIBLE ? a.required_monthly : null);
  return { percent, monthly: monthly || null, months: monthly ? Math.ceil(a.remaining / monthly) : null };
}

const monthsText = (n) => (lang === "ar" && n > 10 ? `${n} شهرًا` : n === 1 ? t("חודש אחד") : n === 2 ? t("חודשיים")
  : t("{n} חודשים", { n: n.toLocaleString(locale) }));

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

const stat = (label, value, className = "") => el("div", className, el("span", "muted", label), el("strong", "", value));

/** The nodes of the meter, to put under the goal's name and amount. */
export function goalMeter(a, planMonthly) {
  const { percent, monthly, months } = meterFacts(a, planMonthly);
  const bar = el("div", "progress meter-bar", el("span"));
  bar.setAttribute("role", "progressbar");
  bar.setAttribute("aria-label", t("התקדמות ליעד"));
  bar.setAttribute("aria-valuemin", "0");
  bar.setAttribute("aria-valuemax", "100");
  bar.setAttribute("aria-valuenow", String(percent));
  bar.firstChild.style.width = `${percent}%`;

  const nodes = [el("p", "meter-percent", `${percent}%`), bar,
    el("div", "meter-stats", stat(t("נחסך עד כה"), money(a.saved), "saved"), stat(t("נותר לחסוך"), money(a.remaining)),
      stat(t("יעד כולל"), money(a.target)))];
  if (a.status !== ALREADY_ACHIEVED) {
    nodes.push(el("div", "meter-stats meter-pace",
      stat(t("חיסכון חודשי"), monthly ? money(monthly) : t("עוד לא נקבע")),
      ...(months ? [stat(t("זמן משוער"), monthsText(months))] : [])));
  }
  return nodes;
}
