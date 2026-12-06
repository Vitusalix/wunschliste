// The fixed texts of the app (buttons, headings, hints, messages) in German or English.
// German is written in the code and is the key: t('Speichern'). English lives in js/i18n/en-*.js, one file per area;
// a text without English shows in German. Variables in braces: t('{name} hat Geburtstag', { name }).
// Which language: the person's own (persons.lang, chosen under "Darstellung"); before sign-in the one this device used last.
// Test (English missing or left over, German outside of t()): node js/i18n.test.mjs
import { EN } from './i18n/en.js';

const KEY = 'wunschliste-lang';
let current = saved();
apply();

function saved() {
  try { return globalThis.localStorage?.getItem(KEY) === 'en' ? 'en' : 'de'; } catch { return 'de'; }
}

function apply() {
  const root = globalThis.document?.documentElement;
  if (root) root.lang = current;
}

export const lang = () => current;
// For dates, times, numbers and prices: 5 Dec 2026, €12.50 in English.
export const locale = () => (current === 'en' ? 'en-GB' : 'de-DE');

// Switches the language and keeps it on this device; true if it changed. js/app.js then draws the screen again.
export function setLang(next) {
  const value = next === 'en' ? 'en' : 'de';
  try { globalThis.localStorage?.setItem(KEY, value); } catch { /* private mode: only for this visit */ }
  if (value === current) return false;
  current = value;
  apply();
  globalThis.dispatchEvent?.(new Event('wishlist-lang'));
  return true;
}

// The screens before sign-in offer the choice too; js/app.js then hands it on to the person (persons.lang).
let picked = false;
export function pickLang(next) {
  picked = true;
  return setLang(next);
}
export const pickedBeforeSignIn = () => picked;

const fill = (text, vars) => (vars ? text.replace(/\{(\w+)\}/g, (all, name) => String(vars[name] ?? all)) : text);
const own = (text) => (current === 'en' && Object.hasOwn(EN, text) ? EN[text] : text);

export function t(text, vars) {
  return fill(own(text), vars);
}

// One or many: tn(count, '{n} Wunsch', '{n} Wünsche'). n is there for the text by itself.
export function tn(n, one, many, vars) {
  return t(n === 1 ? one : many, { n, ...vars });
}

// A text with something that is not text in it, for h(): tp('Von {name}', { name: h('b', null, name) }) -> ['Von ', <b>].
export function tp(text, vars) {
  return own(text).split(/(\{\w+\})/).filter(Boolean)
    .map((piece) => { const name = /^\{(\w+)\}$/.exec(piece)?.[1]; return name && name in vars ? vars[name] : piece; });
}

// Marks a German text that waits in a list and is translated only where it is shown: label: mark('Chats') ... t(tab.label).
export const mark = (text) => text;
