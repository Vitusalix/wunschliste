// Unit test for js/once.js. Run: node js/once.test.mjs
import assert from 'node:assert/strict';
import { knownIds, arrivedWishes } from './once.js';

let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log(`ok  ${name}`); };
const wish = (id, title, extra = {}) => ({ id, owner_id: 'anna', title, url: null, price: null, note: null, ...extra });
const row = (title, extra = {}) => ({ title, url: null, price: null, ...extra });
const ids = (list) => list.map((w) => w?.id ?? null);

test('known are only the own, open wishes', () => {
  assert.deepEqual(knownIds([wish('a', 'A'), wish('b', 'B', { owner_id: 'ben' }), wish('c', 'C', { gifted_at: 'x' })], 'anna'), ['a']);
});
test('nothing arrived', () => {
  assert.deepEqual(ids(arrivedWishes([row('Buch'), row('Ball')], [], [], 'anna')), [null, null]);
});
test('everything arrived, in whatever order', () => {
  assert.deepEqual(ids(arrivedWishes([row('Buch'), row('Ball')], [], [wish('2', 'Ball'), wish('1', 'Buch')], 'anna')), ['1', '2']);
});
test('a wish that was there before does not count', () => {
  assert.deepEqual(ids(arrivedWishes([row('Buch')], ['old'], [wish('old', 'Buch')], 'anna')), [null]);
  assert.deepEqual(ids(arrivedWishes([row('Buch')], ['old'], [wish('old', 'Buch'), wish('new', 'Buch')], 'anna')), ['new']);
});
test('two equal lines need two wishes', () => {
  assert.deepEqual(ids(arrivedWishes([row('Buch'), row('Buch')], [], [wish('1', 'Buch')], 'anna')), ['1', null]);
  assert.deepEqual(ids(arrivedWishes([row('Buch'), row('Buch')], [], [wish('1', 'Buch'), wish('2', 'Buch')], 'anna')), ['1', '2']);
});
test('link and price must fit too', () => {
  const rows = [row('Buch', { price: '10 €' }), row('Buch', { url: 'https://a.de' })];
  assert.deepEqual(ids(arrivedWishes(rows, [], [wish('1', 'Buch')], 'anna')), [null, null]);
  assert.deepEqual(ids(arrivedWishes(rows, [], [wish('1', 'Buch', { url: 'https://a.de' }), wish('2', 'Buch', { price: '10 €' })], 'anna')), ['2', '1']);
});
test('the note must fit too, also on a second try', () => {
  const rows = [row('Schuhe', { note: 'Größe 39' }), row('Schuhe', { note: 'Größe 41' }), row('Schuhe')];
  const there = [wish('1', 'Schuhe', { note: 'Größe 41' }), wish('2', 'Schuhe')];
  assert.deepEqual(ids(arrivedWishes(rows, [], there, 'anna')), [null, '1', '2']);
  assert.deepEqual(ids(arrivedWishes(rows, [], [...there, wish('3', 'Schuhe', { note: 'Größe 39' })], 'anna')), ['3', '1', '2']);
  assert.deepEqual(ids(arrivedWishes([row('Tee', { note: null })], [], [wish('1', 'Tee')], 'anna')), ['1']);
});
test('missing and empty link or price are the same', () => {
  assert.deepEqual(ids(arrivedWishes([{ title: 'Buch' }], [], [wish('1', 'Buch')], 'anna')), ['1']);
});
test('wishes of others, deleted and gifted ones do not count', () => {
  for (const other of [{ owner_id: 'ben' }, { deleted_at: 'x' }, { gifted_at: 'x' }]) {
    assert.deepEqual(ids(arrivedWishes([row('Buch')], [], [wish('1', 'Buch', other)], 'anna')), [null]);
  }
});
test('the list itself stays as it is', () => {
  const list = [wish('1', 'Buch')];
  arrivedWishes([row('Buch')], [], list, 'anna');
  assert.equal(list.length, 1);
});
console.log(`once: ${passed}/${passed} passed`);
