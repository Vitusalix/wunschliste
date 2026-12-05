// Unit test for js/split.js. Run: node js/split.test.mjs
import assert from 'node:assert/strict';
import { splitPot, euro, parseCents, moneyOf } from './split.js';

const share = (person_id, cents = null, settled_at = null) => ({ person_id, cents, settled_at });
const pot = (total_cents, shares, payer_in = true, payer_id = 'ben', id = 'p1') => ({ id, payer_id, total_cents, payer_in, shares });
const cents = (p) => splitPot(p).lines.map((l) => l.cents);

// equal parts, the payer with them
assert.deepEqual(cents(pot(6000, [share('anna'), share('cara')])), [2000, 2000]);
assert.equal(splitPot(pot(6000, [share('anna'), share('cara')])).payer_cents, 2000);
// the payer only lays out
assert.deepEqual(cents(pot(6000, [share('anna'), share('cara')], false)), [3000, 3000]);
assert.equal(splitPot(pot(6000, [share('anna'), share('cara')], false)).payer_cents, 0);
// cents left over stay with the payer
assert.deepEqual(cents(pot(1000, [share('anna'), share('cara')])), [333, 333]);
assert.equal(splitPot(pot(1000, [share('anna'), share('cara')])).payer_cents, 334);
assert.deepEqual(cents(pot(1001, [share('anna'), share('cara')], false)), [500, 500]);
assert.equal(splitPot(pot(1001, [share('anna'), share('cara')], false)).payer_cents, 1);
// a fixed amount first, the rest in equal parts
assert.deepEqual(cents(pot(6000, [share('anna', 1000), share('cara')])), [1000, 2500]);
assert.equal(splitPot(pot(6000, [share('anna', 1000), share('cara')])).payer_cents, 2500);
assert.deepEqual(splitPot(pot(6000, [share('anna', 1000), share('cara')])).lines.map((l) => l.fixed), [true, false]);
// only fixed amounts, nobody left for the rest: the payer carries it
assert.deepEqual(cents(pot(6000, [share('anna', 1000)], false)), [1000]);
assert.equal(splitPot(pot(6000, [share('anna', 1000)], false)).payer_cents, 5000);
// nobody in yet
assert.equal(splitPot(pot(6000, [])).payer_cents, 6000);
assert.equal(splitPot(pot(6000, [], false)).payer_cents, 6000);
// never below zero, even with old numbers
assert.deepEqual(cents(pot(500, [share('anna', 1000), share('cara')])), [1000, 0]);
assert.equal(splitPot(pot(500, [share('anna', 1000), share('cara')])).payer_cents, 0);

// amounts
assert.equal(euro(6000), '60 €');
assert.equal(euro(1250), '12,50 €');
assert.equal(euro(123456), '1.234,56 €');
assert.equal(euro(0), '0 €');
for (const [typed, want] of [['60', 6000], ['60,5', 6050], ['12.50 €', 1250], ['1.234,56', 123456], ['1.234', 123400],
  ['39,-', 3900], ['39.', 3900], [' 7 Euro ', 700], ['0', 0], ['', null], ['  ', null], ['abc', NaN], ['-5', NaN]]) {
  assert.deepEqual(parseCents(typed), want, `parseCents(${JSON.stringify(typed)})`);
}

// what I pay and get, never set off against each other
const pots = [
  pot(6000, [share('me'), share('cara', null, '2026-12-05')], true, 'ben', 'a'), // I pay Ben 20
  pot(3000, [share('me', 1000)], false, 'ben', 'b'), // I pay Ben 10
  pot(4000, [share('ben'), share('cara')], true, 'me', 'c'), // Ben and Cara pay me 13,33 each
  pot(900, [share('cara')], true, 'dora', 'd'), // nothing of mine
];
const { pay, get } = moneyOf(pots, 'me');
assert.deepEqual(pay.map((p) => [p.person_id, p.open, p.lines.length]), [['ben', 3000, 2]]);
assert.deepEqual(get.map((p) => [p.person_id, p.open]), [['ben', 1333], ['cara', 1333]]);
const done = moneyOf([pot(6000, [share('me', null, '2026-12-05')], true, 'ben')], 'me');
assert.deepEqual(done.pay.map((p) => [p.person_id, p.open, p.lines.length]), [['ben', 0, 1]]);

console.log('split.js: all checks passed');
