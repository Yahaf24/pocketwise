// Every Hebrew text in the app has an English translation (js/en.js). Run: node --test "tests/js/*.test.js"
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AR } from "../../frontend/js/ar.js";
import { EN } from "../../frontend/js/en.js";
import { t } from "../../frontend/js/i18n.js";

const PAGES = ["index.html", "privacy.html", "auth/account.html", "auth/forgot-password.html", "auth/reset-password.html", "auth/login.html", "auth/signup.html"];
const SCRIPTS = ["plan.js", "auth.js", "auth-pages.js", "auth-validation.js", "storage.js", "goal-light.js", "money-rain.js", "party-lights.js", "purchase.js", "welcome.js", "celebration-sound.js", "month-donut.js", "goal-meter.js", "category-chart.js", "gift.js", "reports.js", "reports-export.js", "reports-pdf.js", "month-editor.js", "goals.js", "goals-data.js", "wishlist.js", "wishlist-data.js", "assistant.js", "assistant-data.js", "challenges.js", "challenges-data.js", "simulator.js", "simulator-data.js", "alerts.js", "alerts-data.js"];
const HEBREW = /[א-ת]/;
const read = (path) => readFileSync(new URL(`../../frontend/${path}`, import.meta.url), "utf8");
const missing = (texts) => [...new Set(texts)].filter((text) => HEBREW.test(text) && !(Object.hasOwn(EN, text) && Object.hasOwn(AR, text)));

test("fixed text in the pages is translated", () => {
  for (const page of PAGES) {
    const html = read(page).replace(/<!--[\s\S]*?-->|<script[\s\S]*?<\/script>/g, "");
    const text = html.split(/<[^>]*>/);
    const attributes = [...html.matchAll(/(?:aria-label|placeholder|alt|title)="([^"]*)"/g)].map((m) => m[1]);
    assert.deepEqual(missing([...text, ...attributes].map((s) => s.trim().replace(/\s+/g, " "))), [], page);
  }
});

test("messages in the scripts are translated", () => {
  for (const script of SCRIPTS) {
    const code = read(`js/${script}`).replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, "");
    const strings = [...code.matchAll(/"([^"\n]*)"|`([^`]*)`/g)].map((m) => m[1] ?? m[2].replace(/\$\{[^}]*\}/g, ""));
    assert.deepEqual(missing(strings), [], script);
  }
});

test("translations have no Hebrew left and keep the same placeholders", () => {
  const names = (text) => (text.match(/\{\w+\}/g) ?? []).sort();
  assert.deepEqual(Object.keys(AR), Object.keys(EN));
  for (const [he, other] of [...Object.entries(EN), ...Object.entries(AR)]) {
    assert.ok(!HEBREW.test(other), other);
    assert.deepEqual(names(other), names(he), he);
  }
});

test("Hebrew is the default, and English fills in the values", () => {
  assert.equal(t("בית"), "בית");
  assert.equal(t("{n} חודשים", { n: 3 }), "3 חודשים");
  assert.equal(t("{n} חודשים", { n: 3 }, "en"), "3 months");
  assert.equal(t("{n} חודשים", { n: 3 }, "ar"), "3 أشهر");
});
