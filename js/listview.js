// How a wish list is sorted, numbered and shown. Pure functions: node js/listview.test.mjs
// Nothing in here looks at reservations: order and numbers must not tell anything about them.
import { detectCurrency } from './price.js';
import { mark } from './i18n.js';

export const SORTS = [
  ['list', mark('Reihenfolge der Liste')],
  ['az', mark('A bis Z')],
  ['cheap', mark('Preis: niedrig zuerst')],
  ['dear', mark('Preis: hoch zuerst')],
  ['fav', mark('Herzenswünsche zuerst')],
];
export const VIEWS = [['big', mark('Groß')], ['slim', mark('Schmal')]];

const words = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });
const byText = (a, b) => (a < b ? -1 : Number(a > b));
const byTitle = (a, b) => words.compare(a.title || '', b.title || '');
const hasPosition = (wish) => Number.isFinite(wish.position);

// The order of the list itself: by position where there is one (wishes without one come after), else by time. An import
// adds all its wishes at the same moment, so the name decides then; the id only keeps two equal ones from jumping.
function byList(a, b) {
  if (hasPosition(a) !== hasPosition(b)) return hasPosition(a) ? -1 : 1;
  return (hasPosition(a) ? a.position - b.position : 0)
    || byText(a.created_at || '', b.created_at || '') || byTitle(a, b) || byText(String(a.id), String(b.id));
}

// "1.299,90" -> 1299.9, "12.5" -> 12.5, "1.200" -> 1200, "39,-" -> 39
function toNumber(text) {
  const num = text.replace(/['\s   ]/g, '').replace(/[.,]+$/, '');
  const sep = Math.max(num.lastIndexOf(','), num.lastIndexOf('.'));
  const decimals = sep < 0 ? 0 : num.length - sep - 1;
  return decimals === 1 || decimals === 2
    ? Number(`${num.slice(0, sep).replace(/[.,]/g, '')}.${num.slice(sep + 1)}`)
    : Number(num.replace(/[.,]/g, ''));
}

const NUM = "\\d[\\d.,']*(?:[\\u00a0\\u202f\\u2009 ]\\d{3}(?!\\d))*(?:,\\d{1,2})?";
const CUR = '(?:€|eur(?:os?)?|(?:us-?)?\\$|usd|dollar)';
const RANGE = new RegExp(`(${NUM})(?:,?-)?\\s*${CUR}?\\s*(?:-|–|bis)\\s*${CUR}?\\s*(${NUM})`, 'i');
const AFTER = new RegExp(`(${NUM})(?:-|–)?\\s*${CUR}`, 'i');
const BEFORE = new RegExp(`${CUR}\\s*(${NUM})`, 'i');
const FIRST = new RegExp(`(${NUM})`);
const SIGN = new RegExp(CUR, 'i');

// What a price is sorted by: { value, currency }, or null without a number. A range counts with its middle ("20-30 €" = 25),
// "ab" and "max." with their number, and of several numbers the one next to the currency counts ("2 x 10 €" = 10).
export function priceOf(text) {
  const raw = String(text || '');
  let range = RANGE.exec(raw);
  // "10-12 Stück 5 €": with a currency somewhere else the two numbers are no price
  if (range && SIGN.test(raw) && !SIGN.test(raw.slice(range.index, range.index + range[0].length + 5))) range = null;
  const found = range || AFTER.exec(raw) || BEFORE.exec(raw) || FIRST.exec(raw);
  if (!found) return null;
  const value = range ? (toNumber(range[1]) + toNumber(range[2])) / 2 : toNumber(found[1]);
  return Number.isFinite(value) ? { value, currency: detectCurrency(raw) || 'EUR' } : null;
}

// Euro and Dollar are not converted: first all Euro prices, then all Dollar prices, then the wishes without a price.
function byPrice(direction) {
  const group = (price) => (price ? ['EUR', 'USD'].indexOf(price.currency) : 2);
  return (a, b) => {
    const [p, q] = [priceOf(a.price), priceOf(b.price)];
    return group(p) - group(q) || (p ? (p.value - q.value) * direction : 0);
  };
}

export function mixedCurrencies(wishes) {
  return new Set(wishes.map((wish) => priceOf(wish.price)?.currency).filter(Boolean)).size > 1;
}

// A new array; equal ones stay in the order of the list.
export function sortWishes(wishes, sort = 'list') {
  const list = [...wishes].sort(byList);
  if (sort === 'az') return list.sort(byTitle);
  if (sort === 'cheap') return list.sort(byPrice(1));
  if (sort === 'dear') return list.sort(byPrice(-1));
  if (sort === 'fav') return list.sort((a, b) => Number(Boolean(b.favorite)) - Number(Boolean(a.favorite)));
  return list;
}

// ---------- remembered on this device (may be missing or broken) ----------
const KEY = 'wunschliste-ansicht';
const known = (pairs, value) => (pairs.some(([key]) => key === value) ? value : pairs[0][0]);

export function loadChoice(storage) {
  let saved = {};
  try { saved = JSON.parse(storage.getItem(KEY)) || {}; } catch { /* nothing usable: the defaults */ }
  return { sort: known(SORTS, saved.sort), view: known(VIEWS, saved.view) };
}

export function saveChoice(storage, choice) {
  try { storage.setItem(KEY, JSON.stringify({ sort: choice.sort, view: choice.view })); } catch { /* only for this visit */ }
}
