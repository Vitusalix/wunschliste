// Unit test for js/yearcheck.js. Run: node js/yearcheck.test.mjs
import assert from 'node:assert/strict';
import { seasonOf, yearCheckDue, yearCheckDone } from './yearcheck.js';

const day = (y, m, d, hour = 12) => new Date(y, m - 1, d, hour);
const store = () => { const map = new Map(); return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)) }; };

// the season: 27.12. to 31.01., named after the year that starts
assert.equal(seasonOf(day(2026, 12, 26, 23)), null);
assert.equal(seasonOf(day(2026, 12, 27, 0)), '2027');
assert.equal(seasonOf(day(2026, 12, 31, 23)), '2027');
assert.equal(seasonOf(day(2027, 1, 1, 0)), '2027');
assert.equal(seasonOf(day(2027, 1, 31, 23)), '2027');
assert.equal(seasonOf(day(2027, 2, 1, 0)), null);
assert.equal(seasonOf(day(2027, 6, 15)), null);

// asked once per person and season, only with open wishes
const s = store();
const ask = (person, now, wishes = 3) => yearCheckDue({ person, wishes, now, storage: s });
assert.equal(ask('p1', day(2026, 12, 10)), false, 'not before the season');
assert.equal(ask('p1', day(2026, 12, 28)), true);
assert.equal(ask('p1', day(2026, 12, 28), 0), false, 'nothing to ask without wishes');
yearCheckDone({ person: 'p1', now: day(2026, 12, 28), storage: s });
assert.equal(ask('p1', day(2027, 1, 20)), false, 'answered in December counts for January');
assert.equal(ask('p2', day(2027, 1, 20)), true, 'another person on the same device is asked');
assert.equal(ask('p1', day(2027, 12, 28)), true, 'asked again a year later');
yearCheckDone({ person: 'p1', now: day(2027, 3, 1), storage: s }); // outside the season: nothing remembered
assert.equal(ask('p1', day(2027, 12, 28)), true);

// a broken or missing memory asks again instead of failing
const broken = { getItem: () => '{nope', setItem: () => { throw new Error('full'); } };
assert.equal(yearCheckDue({ person: 'p1', wishes: 1, now: day(2027, 1, 2), storage: broken }), true);
assert.doesNotThrow(() => yearCheckDone({ person: 'p1', now: day(2027, 1, 2), storage: broken }));

console.log('yearcheck: all passed');
