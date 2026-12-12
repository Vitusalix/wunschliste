// node js/shopping.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shoppingList, boughtKey, estimateCents, stillFree } from './shopping.js';

const at = (min) => `2026-12-08T12:${String(min).padStart(2, '0')}:00.000+00:00`;
const base = () => ({
  me: 'me',
  wishes: [
    { id: 'w1', owner_id: 'anna', title: 'Jacke', price: '80 €', created_at: at(1) },
    { id: 'w2', owner_id: 'ben', title: 'Kopfhörer', created_at: at(2) },
    { id: 'w3', owner_id: 'anna', title: 'Schal', created_at: at(3) },
    { id: 'w4', owner_id: 'ben', title: 'Buch', gifted_at: at(9), created_at: at(4) },
  ],
  reservations: [
    { id: 'r1', wish_id: 'w1', reserved_by: 'me', created_at: at(10) },
    { id: 'r2', wish_id: 'w2', reserved_by: 'me', created_at: at(11) },
    { id: 'r3', wish_id: 'w3', reserved_by: 'cara', created_at: at(12) },
    { id: 'r4', wish_id: 'w4', reserved_by: 'me', created_at: at(13) },
  ],
  gifts: [
    { id: 'g1', recipient_id: 'anna', title: 'Sternenkarte', buyer_id: 'me', created_at: at(14) },
    { id: 'g2', recipient_id: 'ben', title: 'Tasse', buyer_id: 'cara', created_at: at(15) },
  ],
  pots: [],
  bought: [],
});

test('only what I took on, grouped by the person it is for', () => {
  const list = shoppingList(base());
  assert.deepEqual(list.groups.map((g) => g.personId), ['anna', 'ben']);
  assert.deepEqual(list.groups[0].items.map((i) => i.title), ['Jacke', 'Sternenkarte']);
  assert.deepEqual(list.groups[1].items.map((i) => i.title), ['Kopfhörer']);
  assert.equal(list.open, 3);
  assert.equal(list.done, 0);
});
test('what is already given leaves the list', () => {
  const list = shoppingList(base());
  assert.deepEqual(list.given.map((i) => i.title), ['Buch']);
});
test('ticking off moves nothing: neither the item nor its person (Vitus 08.12.)', () => {
  const s = base();
  s.bought = [{ reservation_id: 'r1', gift_id: null }, { reservation_id: 'r2', gift_id: null }, { reservation_id: null, gift_id: 'g1' }];
  const list = shoppingList(s);
  assert.equal(list.open, 0);
  assert.equal(list.done, 3);
  s.bought = [{ reservation_id: 'r1', gift_id: null }];
  const half = shoppingList(s);
  assert.deepEqual(half.groups[0].items.map((i) => [i.title, i.bought]), [['Jacke', true], ['Sternenkarte', false]]);
  s.bought = [{ reservation_id: 'r1', gift_id: null }, { reservation_id: null, gift_id: 'g1' }];
  assert.deepEqual(shoppingList(s).groups.map((g) => g.personId), ['anna', 'ben']);
});
test('a price as typed becomes cents to plan with; a span counts with its upper end', () => {
  assert.equal(estimateCents('80 €'), 8000);
  assert.equal(estimateCents('ca. 24,90 €'), 2490);
  assert.equal(estimateCents('20-30 €'), 3000);
  assert.equal(estimateCents('20 bis 30'), 3000);
  assert.equal(estimateCents('ab 15 €'), 1500);
  assert.equal(estimateCents('1.234,50 €'), 123450);
  assert.equal(estimateCents('5 $'), null);
  assert.equal(estimateCents('günstig'), null);
  assert.equal(estimateCents(null), null);
});
test('what it costs me: my share of shared costs, else my own price, else the price on the wish', () => {
  const s = base();
  s.wishes[1].price = '79 €';
  s.myPrices = [{ reservation_id: 'r2', gift_id: null, cents: 4999 }, { reservation_id: 'r3', gift_id: null, cents: 100 }];
  s.pots = [{ id: 'p1', wish_id: 'w1', payer_id: 'me', payer_in: true, total_cents: 9000, shares: [{ person_id: 'cara', cents: null }] }];
  s.bought = [{ reservation_id: 'r2', gift_id: null }];
  const list = shoppingList(s);
  const [jacke, karte] = list.groups[0].items;
  const kopfh = list.groups[1].items[0];
  assert.deepEqual([jacke.cents, jacke.source], [4500, 'pot']);
  assert.deepEqual([kopfh.cents, kopfh.source], [4999, 'mine']);
  assert.deepEqual([karte.cents, karte.source], [null, null]);
  assert.equal(list.groups[0].cents, 4500);
  assert.deepEqual(list.cost, { planned: 4500 + 4999, spent: 4999, unpriced: 1 });
});
test('given away counts as bought; what I give to others counts once it is planned, as spent once paid', () => {
  const s = base();
  s.wishes[3].price = '12 €';
  s.pots = [{ id: 'p2', gift_id: 'g2', payer_id: 'cara', total_cents: 3000, shares: [{ person_id: 'me', cents: null, settled_at: at(30) }, { person_id: 'dora', cents: null }] }];
  assert.deepEqual(shoppingList(s).cost, { planned: 8000 + 1200 + 1500, spent: 1200 + 1500, unpriced: 2 });
});
test('a tick belongs to the reservation or the idea, not to the wish', () => {
  assert.equal(boughtKey({ reservation_id: 'r1', gift_id: null }), 'r:r1');
  assert.equal(boughtKey({ reservation_id: null, gift_id: 'g1' }), 'g:g1');
  const s = base();
  s.bought = [{ reservation_id: 'r3', gift_id: null }]; // not mine: never shown
  assert.equal(shoppingList(s).done, 0);
});
test('a wish the owner deleted stays, marked, so I can decide what to do with it', () => {
  const s = base();
  s.wishes[0].deleted_at = at(20);
  const item = shoppingList(s).groups[0].items.find((i) => i.title === 'Jacke');
  assert.equal(item.gone, true);
});
test('shared costs: my own presents carry their pot, others\' presents I give to are listed apart', () => {
  const s = base();
  s.pots = [
    { id: 'p1', wish_id: 'w1', payer_id: 'me', total_cents: 9000, shares: [{ person_id: 'cara', cents: null }] },
    { id: 'p2', gift_id: 'g2', payer_id: 'cara', total_cents: 3000, shares: [{ person_id: 'me', cents: null, settled_at: null }, { person_id: 'dora', cents: null }] },
    { id: 'p3', wish_id: 'w3', payer_id: 'cara', total_cents: 1000, shares: [{ person_id: 'dora', cents: null }] },
  ];
  const list = shoppingList(s);
  assert.equal(list.groups[0].items[0].pot.id, 'p1');
  assert.deepEqual(list.chipIn.map((c) => [c.pot.id, c.recipient, c.title, c.cents, c.settled]), [['p2', 'ben', 'Tasse', 1500, false]]);
});
test('nothing taken on: an empty list', () => {
  const list = shoppingList({ me: 'me', wishes: [], reservations: [], gifts: [], pots: [], bought: [] });
  assert.deepEqual(list, { groups: [], chipIn: [], given: [], open: 0, done: 0, cost: { planned: 0, spent: 0, unpriced: 0 } });
});

test('still free: an or-group counts once, taken as soon as one of its wishes is; the order stays', () => {
  const wishes = {
    anna: [{ id: 'a1' }, { id: 'a2', or_group: 'x' }, { id: 'a3', or_group: 'x' }, { id: 'a4' }],
    ben: [{ id: 'b1' }],
    cara: [],
  };
  const taken = new Set(['a3', 'b1']);
  const people = [{ id: 'ben' }, { id: 'anna' }, { id: 'cara' }];
  assert.deepEqual(stillFree(people, (id) => wishes[id], (w) => taken.has(w.id)), [
    { id: 'ben', total: 1, free: 0 },
    { id: 'anna', total: 3, free: 2 },
    { id: 'cara', total: 0, free: 0 },
  ]);
});
