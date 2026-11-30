// Unit test for js/listview.js. Run: node js/listview.test.mjs
// All wishes in here are invented.
import assert from 'node:assert/strict';
import { SORTS, VIEWS, sortWishes, priceOf, mixedCurrencies, loadChoice, saveChoice } from './listview.js';

let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log(`ok  ${name}`); };
const T = '2026-11-29T18:00:00+00:00';
const wish = (title, extra = {}) => ({ id: title, title, price: null, favorite: false, created_at: T, ...extra });
const names = (list, sort) => sortWishes(list, sort).map((w) => w.title).join(' ');
const price = (text) => { const p = priceOf(text); return p && `${p.value} ${p.currency}`; };

test('an import (all at the same moment) is sorted by name, so that equal beginnings stand together', () => {
  const list = ['Wolle rot', 'Anker', 'Wolle blau', 'Kanne'].map((t) => wish(t));
  assert.equal(names(list, 'list'), 'Anker Kanne Wolle blau Wolle rot');
});
test('without positions the time decides, also within one second', () => {
  const at = (s) => `2026-11-29T18:00:${s}+00:00`;
  assert.equal(names([wish('C', { created_at: at('12.5') }), wish('B', { created_at: at('12.45') }), wish('A', { created_at: at('12') })]), 'A B C');
});
test('positions win over time and name, wishes without one come after', () => {
  const list = [wish('A', { position: 3 }), wish('B', { position: 1 }), wish('C', { position: null }), wish('D', { position: 2 }), wish('E', { position: 0 })];
  assert.equal(names(list), 'E B D A C');
});
test('equal positions fall back to time, then name, then id', () => {
  const list = [wish('B', { position: 1 }), wish('A', { position: 1 }), wish('Z', { position: 1, created_at: '2026-11-01' })];
  assert.equal(names(list), 'Z A B');
  const twins = [{ ...wish('X'), id: '2' }, { ...wish('X'), id: '1' }];
  assert.deepEqual(sortWishes(twins).map((w) => w.id), ['1', '2']);
});
test('the result does not depend on the order the server sends', () => {
  const list = ['D', 'A', 'C', 'B'].map((t, i) => wish(t, { position: i % 2 ? i : null, price: `${i} €`, favorite: i === 2 }));
  for (const [sort] of SORTS) assert.equal(names(list, sort), names([...list].reverse(), sort), sort);
});
test('favorites do not jump ahead in the order of the list', () => {
  assert.equal(names([wish('B', { favorite: true, position: 2 }), wish('A', { position: 1 })]), 'A B');
});
test('A bis Z: German letters, small and big alike, numbers by size', () => {
  assert.equal(names(['Zange', 'öl', 'Apfel', 'Ärmel', 'apfelmus'].map((t) => wish(t)), 'az'), 'Apfel apfelmus Ärmel öl Zange');
  assert.equal(names(['Band-10', 'Band-9', 'Band-1'].map((t) => wish(t)), 'az'), 'Band-1 Band-9 Band-10');
});
test('A bis Z: equal names stay in the order of the list', () => {
  const list = [{ ...wish('X', { position: 2 }), id: 'late' }, { ...wish('x', { position: 1 }), id: 'early' }];
  assert.deepEqual(sortWishes(list, 'az').map((w) => w.id), ['early', 'late']);
});
test('importance: favorites first, the rest in the order of the list', () => {
  const list = [wish('A', { position: 1 }), wish('B', { position: 2, favorite: true }), wish('C', { position: 3 }), wish('D', { position: 4, favorite: true })];
  assert.equal(names(list, 'fav'), 'B D A C');
});
test('prices as people write them', () => {
  for (const [text, want] of [['25 €', '25 EUR'], ['ca. 89 €', '89 EUR'], ['12,50 €', '12.5 EUR'], ['12.5', '12.5 EUR'], ['1.299,90 €', '1299.9 EUR'],
    ['1.200 €', '1200 EUR'], ['1 299,90 €', '1299.9 EUR'], ["1'299 €", '1299 EUR'], ['39,- €', '39 EUR'], ['39,-', '39 EUR'], ['ab 20 €', '20 EUR'],
    ['max. 50 €', '50 EUR'], ['€ 15', '15 EUR'], ['25 $', '25 USD'], ['US$ 30', '30 USD'], ['30 USD', '30 USD'], ['40', '40 EUR'], ['~ 35 Euro', '35 EUR']]) {
    assert.equal(price(text), want, text);
  }
});
test('a range counts with its middle', () => {
  for (const text of ['20-30 €', '20 - 30 €', '20–30 €', '20 bis 30 €', '20 € - 30 €', '20 € bis 30 €', '20€-30€', '€ 20 - € 30', 'ca. 20-30 €']) {
    assert.equal(price(text), '25 EUR', text);
  }
  assert.equal(price('1.000-2.000 €'), '1500 EUR');
  assert.equal(price('20-30 $'), '25 USD');
});
test('of several numbers the one at the currency counts', () => {
  for (const [text, want] of [['2 x 10 €', '10 EUR'], ['5 € pro Stück', '5 EUR'], ['3 Paar 12,99 €', '12.99 EUR'], ['12 € (2 Stück)', '12 EUR'], ['10-12 Stück 5 €', '5 EUR']]) {
    assert.equal(price(text), want, text);
  }
});
test('no price', () => {
  for (const text of [null, undefined, '', '   ', 'egal', 'weiß nicht', '€']) assert.equal(price(text), null, String(text));
});
const shop = [wish('Mittel', { price: '50 €' }), wish('Ohne'), wish('Billig', { price: 'ca. 5 €' }), wish('Spanne', { price: '20-30 €' }),
  wish('Dollar', { price: '1 $' }), wish('Teuer', { price: '1.200 €' }), wish('Dollar2', { price: '99 $' }), wish('Auch', { price: 'egal' })];
test('cheap first: Euro, then Dollar, without a price at the end', () => {
  assert.equal(names(shop, 'cheap'), 'Billig Spanne Mittel Teuer Dollar Dollar2 Auch Ohne');
});
test('dear first: the wishes without a price are still at the end', () => {
  assert.equal(names(shop, 'dear'), 'Teuer Mittel Spanne Billig Dollar2 Dollar Auch Ohne');
});
test('equal prices stay in the order of the list, in both directions', () => {
  const list = [wish('B', { price: '10 €', position: 1 }), wish('A', { price: 'ca. 10 €', position: 2 })];
  assert.equal(names(list, 'cheap'), 'B A');
  assert.equal(names(list, 'dear'), 'B A');
});
test('mixed currencies are noticed', () => {
  assert.equal(mixedCurrencies(shop), true);
  assert.equal(mixedCurrencies(shop.filter((w) => !String(w.price).includes('$'))), false);
  assert.equal(mixedCurrencies([wish('A'), wish('B', { price: '3 $' })]), false);
});
test('reservations change nothing: neither order nor number', () => {
  const free = shop.map((w) => ({ ...w }));
  const taken = shop.map((w, i) => ({ ...w, reserved_by: i % 2 ? 'x' : null, gifted_at: null }));
  for (const [sort] of SORTS) assert.equal(names(free, sort), names(taken, sort));
});
test('the list itself is not changed, and an unknown sorting is the normal one', () => {
  const list = [wish('B'), wish('A')];
  assert.equal(names(list, 'nonsense'), 'A B');
  assert.equal(list[0].title, 'B');
});
test('every sorting keeps every wish exactly once', () => {
  for (const [sort] of SORTS) assert.deepEqual(sortWishes(shop, sort).map((w) => w.id).sort(), shop.map((w) => w.id).sort());
});
const memory = (start) => { const s = { v: start }; return { s, getItem: () => s.v ?? null, setItem: (k, v) => { s.v = v; } }; };
test('the choice is remembered', () => {
  const m = memory();
  saveChoice(m, { sort: 'dear', view: 'slim', extra: 1 });
  assert.deepEqual(loadChoice(m), { sort: 'dear', view: 'slim' });
});
test('a missing, broken or foreign choice means the defaults', () => {
  const defaults = { sort: 'list', view: 'big' };
  for (const bad of [undefined, '', '{', 'null', '[]', '"x"', '{"sort":"x","view":7}']) assert.deepEqual(loadChoice(memory(bad)), defaults, String(bad));
  assert.deepEqual(loadChoice({ getItem() { throw new Error('blocked'); } }), defaults);
  assert.deepEqual(loadChoice(undefined), defaults);
  saveChoice({ setItem() { throw new Error('full'); } }, defaults);
  saveChoice(undefined, defaults);
});
test('names for everything that can be chosen', () => {
  assert.deepEqual(SORTS.map(([k]) => k), ['list', 'az', 'cheap', 'dear', 'fav']);
  assert.deepEqual(VIEWS.map(([k]) => k), ['big', 'slim']);
});
console.log(`list view: ${passed}/${passed} passed`);
