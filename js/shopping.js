// "Einkaufsliste" (#/einkauf): everything I take care of, by the person it is for, and what it costs me. Pure, so it
// can be tested (js/shopping.test.mjs); the page is js/views/shopping.js. Only ever built from what I may see: the
// person a present is for never gets reservations, ideas or costs for themselves (RLS); "bought" (027) and my own
// prices and budget (029) are mine alone.
// The order never changes when something is ticked off (Vitus 08.12.): items as I took them on, people likewise.
import { splitPot, parseCents } from './split.js';
import { arrange, tally } from './orview.js';

// "Noch frei bei den anderen" (Vitus 12.12.: variant A, under my own things): per person how many wishes nobody takes
// care of yet. An or-group counts once and is taken as soon as one of its wishes is: the same count as on the overview.
// The people stay in the order given, nothing moves when something gets taken.
export function stillFree(people, wishesOf, isTaken) {
  return people.map((p) => {
    const { taken, total } = tally(arrange(wishesOf(p.id)), isTaken);
    return { id: p.id, total, free: total - taken };
  });
}

// What a "bought" or "my price" row belongs to: a reservation of a wish, or an idea I took on.
export const boughtKey = (row) => (row.reservation_id ? `r:${row.reservation_id}` : `g:${row.gift_id}`);

// A price as typed on a wish ("ca. 25 €", "20-30 €", "ab 15 €") as cents to plan with. A span counts with its upper
// end, which is the safe side for a budget. Another currency or no number: null ("ohne Preis").
export function estimateCents(text) {
  const typed = String(text ?? '').trim();
  if (!typed || /\$|usd|dollar|£|chf/i.test(typed)) return null;
  const amounts = [...typed.matchAll(/\d[\d.,]*/g)].map((m) => parseCents(m[0])).filter((n) => Number.isFinite(n) && n > 0);
  return amounts.length ? Math.max(...amounts) : null;
}

/**
 * @param {{ me: string, wishes: object[], reservations: object[], gifts: object[], pots: object[], bought: object[],
 *   myPrices?: object[] }} s
 * @returns {{ groups: { personId, items, cents }[], chipIn: object[], given: object[], open: number, done: number,
 *   cost: { planned, spent, unpriced } }}
 *   items: { kind, id, key, title, price, url, recipient, bought, gone, pot, cents, source }
 *     cents: what it costs me (null: not known); source: 'pot' (my share), 'mine' (my own price), 'wish' (estimated)
 *   chipIn: shared presents someone else buys and I give money to: { pot, recipient, title, cents, settled }
 */
export function shoppingList({ me, wishes, reservations, gifts, pots, bought, myPrices = [] }) {
  const ticked = new Set(bought.map(boughtKey));
  const own = new Map(myPrices.filter((p) => p.cents != null).map((p) => [boughtKey(p), p.cents]));
  const wishOf = new Map(wishes.map((w) => [w.id, w]));
  const items = [];
  const given = [];
  const costOf = (key, price, pot) => {
    if (pot) return { cents: splitPot(pot).payer_cents, source: 'pot' }; // I lay out the whole, the others give back
    if (own.has(key)) return { cents: own.get(key), source: 'mine' };
    const cents = estimateCents(price);
    return { cents, source: cents == null ? null : 'wish' };
  };

  for (const res of reservations) {
    if (res.reserved_by !== me) continue;
    const wish = wishOf.get(res.wish_id);
    if (!wish) continue; // not mine to see (any more)
    const key = `r:${res.id}`;
    const pot = pots.find((p) => p.wish_id === wish.id) || null;
    const item = {
      kind: 'wish', id: wish.id, key, reservation: res.id, title: wish.title, price: wish.price || null, url: wish.url || null,
      recipient: wish.owner_id, bought: ticked.has(key), gone: Boolean(wish.deleted_at), pot, at: res.created_at, ...costOf(key, wish.price, pot),
    };
    (wish.gifted_at ? given : items).push(item);
  }
  for (const gift of gifts) {
    if (gift.buyer_id !== me) continue;
    const key = `g:${gift.id}`;
    const pot = pots.find((p) => p.gift_id === gift.id) || null;
    const item = {
      kind: 'gift', id: gift.id, key, title: gift.title, price: gift.price || null, url: gift.url || null,
      recipient: gift.recipient_id, bought: ticked.has(key), gone: false, pot, at: gift.created_at, ...costOf(key, gift.price, pot),
    };
    (gift.gifted_at ? given : items).push(item);
  }

  const when = (a, b) => String(a.at || '').localeCompare(String(b.at || ''));
  const byPerson = new Map();
  for (const item of [...items].sort(when)) {
    if (!byPerson.has(item.recipient)) byPerson.set(item.recipient, []);
    byPerson.get(item.recipient).push(item);
  }
  const sum = (list) => list.reduce((s, i) => s + (i.cents || 0), 0);
  const groups = [...byPerson].map(([personId, list]) => ({ personId, items: list, cents: sum(list) }));

  const chipIn = [];
  for (const pot of pots) {
    if (!pot.payer_id || pot.payer_id === me) continue;
    const line = splitPot(pot).lines.find((l) => l.person_id === me);
    if (!line) continue;
    const gift = pot.gift_id && gifts.find((g) => g.id === pot.gift_id);
    const wish = pot.wish_id && wishOf.get(pot.wish_id);
    if ((gift || wish)?.gifted_at) continue;
    chipIn.push({ pot, recipient: gift?.recipient_id || wish?.owner_id || null, title: gift?.title || wish?.title || null,
      cents: line.cents, settled: Boolean(line.settled_at) });
  }

  // What Christmas costs me: what I buy (given away already counts as bought) and what I give to others' presents.
  const mine = [...items, ...given];
  const cost = {
    planned: sum(mine) + chipIn.reduce((s, c) => s + c.cents, 0),
    spent: sum(mine.filter((i) => i.bought || given.includes(i))) + chipIn.filter((c) => c.settled).reduce((s, c) => s + c.cents, 0),
    unpriced: items.filter((i) => i.cents == null).length,
  };
  return { groups, chipIn, given, open: items.filter((i) => !i.bought).length, done: items.filter((i) => i.bought).length, cost };
}
