// Unit test for js/orview.js. Run: node js/orview.test.mjs (invented wishes only)
import assert from 'node:assert/strict';
import { groupOf, arrange, flatten, tally, groupState, orTitle, wishCount } from './orview.js';

let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log(`ok  ${name}`); };
const w = (id, or_group = null, title = id) => ({ id, or_group, title });
const shape = (blocks) => blocks.map((b) => (b.group ? `${b.group}:${b.wishes.map((x) => x.id).join('+')}` : b.wishes[0].id));

test('without the column everything stays as it is', () => {
  const list = [{ id: 'a' }, { id: 'b', or_group: undefined }, { id: 'c', or_group: '' }];
  assert.deepEqual(shape(arrange(list)), ['a', 'b', 'c']);
  assert.equal(groupOf(undefined), null);
  assert.equal(groupOf({ or_group: 7 }), null);
});

test('a group stands where its first wish stands, in the order of the sorting', () => {
  const list = [w('a'), w('b', 'g1'), w('c'), w('d', 'g2'), w('e', 'g1'), w('f', 'g2'), w('g', 'g1')];
  assert.deepEqual(shape(arrange(list)), ['a', 'g1:b+e+g', 'c', 'g2:d+f']);
  assert.deepEqual(flatten(arrange(list)).map((x) => x.id), ['a', 'b', 'e', 'g', 'c', 'd', 'f']);
});

test('a group with one wish left is an ordinary wish', () => {
  assert.deepEqual(shape(arrange([w('a', 'g1'), w('b'), w('c', 'g2'), w('d', 'g2')])), ['a', 'b', 'g2:c+d']);
});

test('nothing gets lost or doubled', () => {
  const list = Array.from({ length: 40 }, (_, i) => w(`x${i}`, i % 3 ? `g${i % 5}` : null));
  const out = flatten(arrange(list)).map((x) => x.id);
  assert.equal(out.length, list.length);
  assert.deepEqual([...out].sort(), list.map((x) => x.id).sort());
});

test('a group counts once, and as taken as soon as one of its wishes is', () => {
  const blocks = arrange([w('a'), w('b', 'g'), w('c', 'g'), w('d')]);
  assert.deepEqual(tally(blocks, (x) => x.id === 'c'), { taken: 1, total: 3 });
  assert.deepEqual(tally(blocks, (x) => ['b', 'c', 'd'].includes(x.id)), { taken: 2, total: 3 });
  assert.deepEqual(tally([], () => true), { taken: 0, total: 0 });
  assert.deepEqual(tally(blocks), { taken: 0, total: 3 }); // the own list: nothing about reservations
});

test('overview and list count the same: a group once', () => {
  const list = [w('a'), w('b', 'g'), w('c', 'g'), w('d', 'h'), w('e')]; // h has one wish left: an ordinary wish
  assert.equal(wishCount(list), 4);
  assert.equal(wishCount(list), tally(arrange(list)).total);
  assert.equal(wishCount([]), 0);
});

test('what a group says to those who give', () => {
  assert.deepEqual(groupState([undefined, undefined], 'me'), { kind: 'free', mine: false, other: null, count: 0 });
  assert.deepEqual(groupState([undefined, 'p3'], 'me'), { kind: 'taken', mine: false, other: 'p3', count: 1 });
  assert.deepEqual(groupState(['me', undefined], 'me'), { kind: 'mine', mine: true, other: null, count: 1 });
  assert.deepEqual(groupState(['me', 'p3', 'p4'], 'me'), { kind: 'mine', mine: true, other: 'p3', count: 3 });
});

test('"A oder B" fits one line', () => {
  assert.equal(orTitle([w('a', 'g', 'Teekanne blau'), w('b', 'g', 'Teekanne grün')]), 'Teekanne blau oder Teekanne grün');
  const long = orTitle([w('a', 'g', 'x'.repeat(50)), w('b', 'g', 'y'.repeat(50))]);
  assert.equal(long.length, 60);
  assert.ok(long.endsWith('…'));
});

console.log(`${passed} passed`);
