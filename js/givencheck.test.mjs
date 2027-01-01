// Unit test for js/givencheck.js. Run: node js/givencheck.test.mjs
import assert from 'node:assert/strict';
import { givenDue, givenItems, givenLater, startsTicked } from './givencheck.js';

const day = (y, m, d, hour = 12) => new Date(y, m - 1, d, hour);
const store = () => { const map = new Map(); return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)) }; };
const item = (id, more = {}) => ({ id, bought: false, gone: false, at: day(2026, 12, 1).toISOString(), ...more });
const ids = (list) => list.map((x) => x.id);

const groups = [{ items: [item('a', { bought: true }), item('b')] }, { items: [item('c', { gone: true }), item('d', { at: day(2026, 12, 25, 23).toISOString() }),
  item('e', { at: day(2026, 12, 26, 1).toISOString() }), item('f', { at: null })] }];
assert.deepEqual(ids(givenItems(groups, day(2027, 1, 1))), ['a', 'b', 'd', 'f'], 'not what was deleted, not what I took on after Christmas');
assert.deepEqual(ids(givenItems(groups, day(2026, 12, 28))), ['a', 'b', 'd', 'f'], 'the same Christmas in December');
assert.deepEqual(givenItems(groups, day(2026, 12, 26)), [], 'not before the 27th');
assert.deepEqual(givenItems(groups, day(2027, 2, 1)), []);

assert.deepEqual(startsTicked([item('a'), item('b')]), [true, true], 'nobody ticked "gekauft": all of it');
assert.deepEqual(startsTicked([item('a', { bought: true }), item('b')]), [true, false], 'not bought, not given');

const s = store();
const due = (now, person = 'p1', items = [item('a')]) => givenDue({ person, items, now, storage: s });
assert.equal(due(day(2027, 1, 1)), true);
assert.equal(due(day(2027, 1, 1), 'p1', []), false, 'nothing to ask about');
assert.equal(due(day(2026, 11, 20)), false);
givenLater({ person: 'p1', days: 3, now: day(2027, 1, 1), storage: s });
assert.equal(due(day(2027, 1, 3)), false);
assert.equal(due(day(2027, 1, 5)), true, 'asked again after a few days');
assert.equal(due(day(2027, 1, 3), 'p2'), true, 'another person on the same device');
const broken = { getItem: () => '{nope', setItem: () => { throw new Error('full'); } };
assert.equal(givenDue({ person: 'p1', items: [item('a')], now: day(2027, 1, 2), storage: broken }), true);
assert.doesNotThrow(() => givenLater({ person: 'p1', days: 3, storage: broken }));

console.log('givencheck: all passed');
