// Run: node js/orgroup.test.mjs
import assert from 'node:assert/strict';
import { orJoin, orSiblings } from './orgroup.js';

let passed = 0;
const test = (name, fn) => { fn(); passed += 1; };

const w = (id, owner, or_group = null) => ({ id, owner_id: owner, or_group });

test('siblings: same list and group, not the wish itself', () => {
  const list = [w('a', 'A', 'g'), w('b', 'A', 'g'), w('c', 'A'), w('x', 'B', 'g'), w('d', 'A', 'h')];
  assert.deepEqual(orSiblings(list, list[0]).map((x) => x.id), ['b']);
  assert.deepEqual(orSiblings(list, list[2]), []);
  assert.deepEqual(orSiblings(list, list[4]), []);
  assert.deepEqual(orSiblings(list, null), []);
});

test('join two single wishes: a fresh group', () => {
  assert.deepEqual(orJoin([w('a', 'A'), w('b', 'A'), w('c', 'A')], ['a', 'b'], 'new'), { group: 'new', ids: ['a', 'b'] });
});

test('add a wish to an existing group: the group stays', () => {
  const mine = [w('a', 'A', 'g'), w('b', 'A', 'g'), w('c', 'A')];
  assert.deepEqual(orJoin(mine, ['c', 'a'], 'new'), { group: 'g', ids: ['c', 'a', 'b'] });
});

test('join two groups: one group with all of them', () => {
  const mine = [w('a', 'A', 'g'), w('b', 'A', 'g'), w('c', 'A', 'h'), w('d', 'A', 'h'), w('e', 'A')];
  const r = orJoin(mine, ['a', 'c'], 'new');
  assert.equal(r.group, 'g');
  assert.deepEqual(r.ids.sort(), ['a', 'b', 'c', 'd']);
});

test('ids that are not my wishes are left out', () => {
  assert.deepEqual(orJoin([w('a', 'A')], ['a', 'zz'], 'new'), { group: 'new', ids: ['a'] });
});

console.log(`orgroup: ${passed}/${passed} passed`);
