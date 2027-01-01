// Unit test for js/firststeps.js. Run: node js/firststeps.test.mjs
import assert from 'node:assert/strict';
import { isNew, remember, steps } from './firststeps.js';

const store = () => { const map = new Map(); return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)) }; };
const now = new Date('2027-01-10T12:00:00Z');
const s = store();
const ask = (person, wishes, since = '2027-01-01T00:00:00Z', storage = s) => isNew({ person, since, wishes, now, storage });

assert.equal(ask('p1', 0), true, 'new and nothing wished for yet');
assert.equal(ask('p1', 1), true, 'the card stays after the first wish, the other steps are still open');
remember({ person: 'p1', value: 'done', storage: s });
assert.equal(ask('p1', 0), false, 'closed or finished: never again');
assert.equal(ask('p2', 3), false, 'has wishes already');
assert.equal(ask('p2', 0), false, 'and emptying the list later does not make a beginner');
assert.equal(ask('p3', 0, '2026-01-01T00:00:00Z'), false, 'here for a year');
assert.equal(ask('p4', 0, undefined), true, 'another person on the same device');
assert.equal(ask('p5', 0, null), false, 'no date known');
const broken = { getItem: () => '{nope', setItem: () => { throw new Error('full'); } };
assert.equal(ask('p1', 0, '2027-01-01T00:00:00Z', broken), true);

const keys = (x) => steps({ wishes: 0, push: 'off', installed: false, canInstall: true, ...x }).map((i) => i.key + (i.done ? '✓' : ''));
assert.deepEqual(keys({}), ['wish', 'push', 'app']);
assert.deepEqual(keys({ wishes: 2, push: 'on', installed: true, canInstall: false }), ['wish✓', 'push✓', 'app✓']);
assert.deepEqual(keys({ push: 'install-first' }), ['wish', 'app', 'push'], 'iPhone: home screen first');
assert.deepEqual(keys({ push: 'unsupported', canInstall: false }), ['wish'], 'what does not work here is no step');
assert.deepEqual(keys({ push: 'denied' }), ['wish', 'app']);

console.log('firststeps: all passed');
