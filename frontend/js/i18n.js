// Interface language: Hebrew (right-to-left), Arabic (right-to-left) or English (left-to-right). See D14 in docs/DECISIONS.md.
// The Hebrew text in the pages and scripts is the key; js/ar.js and js/en.js hold the other languages.
// The user picks a language on the first visit. The choice is saved in this browser. Text typed by the user is never translated.

import { AR } from "./ar.js";
import { EN } from "./en.js";

const LANG_KEY = "pocketwise.lang";
const ATTRIBUTES = ["aria-label", "placeholder", "alt", "title"];
const DICTIONARIES = { ar: AR, en: EN };
const NAMES = { he: "עברית", ar: "العربية", en: "English" };

/** The saved choice; null when the user hasn't chosen yet; "he" when the browser can't save a choice. */
function savedLang() {
  try {
    const value = localStorage.getItem(LANG_KEY);
    return Object.hasOwn(NAMES, value ?? "") ? value : null;
  } catch {
    return "he";
  }
}

const chosen = savedLang();
export const lang = chosen ?? "he";
export const locale = { he: "he-IL", ar: "ar-JO-u-nu-latn", en: "en-GB" }[lang];

/** `he` in the chosen language, with {name} placeholders filled from `values`. */
export function t(he, values = {}, to = lang) {
  const dictionary = DICTIONARIES[to];
  const text = dictionary && Object.hasOwn(dictionary, he) ? dictionary[he] : he;
  return text.replace(/\{(\w+)\}/g, (match, name) => (Object.hasOwn(values, name) ? values[name] : match));
}

/** Translate the fixed text of a page. Runs once, before the scripts add the user's own data. */
function translatePage() {
  const translate = (text) => {
    const key = text.trim().replace(/\s+/g, " ");
    const dictionary = DICTIONARIES[lang];
    return Object.hasOwn(dictionary, key) ? text.match(/^\s*/)[0] + dictionary[key] + text.match(/\s*$/)[0] : text;
  };
  const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) walker.currentNode.nodeValue = translate(walker.currentNode.nodeValue);
  for (const node of document.querySelectorAll(ATTRIBUTES.map((a) => `[${a}]`).join(","))) {
    for (const a of ATTRIBUTES) if (node.hasAttribute(a)) node.setAttribute(a, translate(node.getAttribute(a)));
  }
}

/** Save the choice and show the page in it. */
function choose(next, dialog, firstVisit) {
  try {
    localStorage.setItem(LANG_KEY, next);
  } catch {
    dialog.close(); // the browser doesn't allow saving, so the language can't change
    return;
  }
  if (next === lang && !firstVisit) dialog.close();
  else location.reload();
}

/** The window with the three languages. On the first visit it is a full page, and stays until one is picked. */
function languageDialog(firstVisit) {
  const dialog = document.createElement("dialog");
  dialog.className = "lang-dialog";
  dialog.setAttribute("aria-labelledby", "lang-title");
  const title = document.createElement("h2");
  title.id = "lang-title";
  for (const [code, text] of [["he", "בחרו שפה"], ["ar", "اختاروا اللغة"], ["en", "Choose a language"]]) {
    const line = document.createElement("span");
    line.lang = code;
    line.dir = "auto";
    line.textContent = text;
    title.append(line);
  }
  if (firstVisit) {
    dialog.classList.add("first");
    const logo = document.createElement("img");
    logo.src = new URL("../img/logo.svg", import.meta.url).href; // the pages are in two folders
    logo.alt = "";
    logo.width = logo.height = 72;
    const brand = document.createElement("p");
    brand.className = "brand";
    brand.textContent = "PocketWise";
    dialog.append(logo, brand);
  }
  dialog.append(title);
  for (const [code, name] of Object.entries(NAMES)) {
    const button = document.createElement("button");
    button.type = "button";
    button.lang = code;
    button.className = !firstVisit && code === lang ? "primary" : "secondary";
    button.textContent = name;
    button.addEventListener("click", () => choose(code, dialog, firstVisit));
    dialog.append(button);
  }
  dialog.addEventListener("cancel", (event) => { if (firstVisit) event.preventDefault(); });
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

/** The button on each page shows the current language and opens the window. */
function setUpSwitch() {
  for (const button of document.querySelectorAll("[data-lang-switch]")) {
    button.textContent = `🌐 ${NAMES[lang]}`;
    button.addEventListener("click", () => languageDialog(false));
    button.hidden = false;
  }
}

if (typeof document !== "undefined" && typeof document.createTreeWalker === "function") {
  if (lang !== "he") {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    translatePage();
  }
  setUpSwitch();
  if (chosen === null) languageDialog(true);
}
