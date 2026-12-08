// "Einkaufsliste" (#/einkauf): everything I take care of, by the person it is for. Pure, so it can be tested
// (js/shopping.test.mjs); the page is js/views/shopping.js. Only ever built from what I may see: the person a
// present is for never gets reservations, ideas or costs for themselves (RLS), and "bought" (027) is mine alone.
import { splitPot } from './split.js';

// What a "bought" row ticks off: a reservation of a wish, or an idea I took on.
export const boughtKey = (row) => (row.reservation_id ? `r:${row.reservation_id}` : `g:${row.gift_id}`);

/**
 * @param {{ me: string, wishes: object[], reservations: object[], gifts: object[], pots: object[], bought: object[] }} s
 * @returns {{ groups: { personId: string, items: object[] }[], chipIn: object[], given: object[], open: number, done: number }}
 *   items: { kind: 'wish'|'gift', id, key, title, price, url, recipient, bought, gone, pot }
 *   chipIn: shared presents someone else buys and I give money to: { pot, recipient, title, cents, settled }
 */
export function shoppingList({ me, wishes, reservations, gifts, pots, bought }) {
  const ticked = new Set(bought.map(boughtKey));
  const wishOf = new Map(wishes.map((w) => [w.id, w]));
  const items = [];
  const given = [];

  for (const res of reservations) {
    if (res.reserved_by !== me) continue;
    const wish = wishOf.get(res.wish_id);
    if (!wish) continue; // not mine to see (any more)
    const item = {
      kind: 'wish', id: wish.id, key: `r:${res.id}`, reservation: res.id, title: wish.title, price: wish.price || null,
      url: wish.url || null, recipient: wish.owner_id, bought: ticked.has(`r:${res.id}`), gone: Boolean(wish.deleted_at),
      pot: pots.find((p) => p.wish_id === wish.id) || null, at: res.created_at,
    };
    (wish.gifted_at ? given : items).push(item);
  }
  for (const gift of gifts) {
    if (gift.buyer_id !== me) continue;
    const item = {
      kind: 'gift', id: gift.id, key: `g:${gift.id}`, title: gift.title, price: gift.price || null, url: gift.url || null,
      recipient: gift.recipient_id, bought: ticked.has(`g:${gift.id}`), gone: false,
      pot: pots.find((p) => p.gift_id === gift.id) || null, at: gift.created_at,
    };
    (gift.gifted_at ? given : items).push(item);
  }

  // Still to buy first, then what is bought; inside each in the order I took them on.
  const order = (a, b) => Number(a.bought) - Number(b.bought) || String(a.at || '').localeCompare(String(b.at || ''));
  const byPerson = new Map();
  for (const item of items) {
    if (!byPerson.has(item.recipient)) byPerson.set(item.recipient, []);
    byPerson.get(item.recipient).push(item);
  }
  const groups = [...byPerson].map(([personId, list]) => ({ personId, items: list.sort(order) }));
  // People with something still to buy first, then by the oldest thing I took on for them.
  const allBought = (g) => Number(g.items.every((i) => i.bought));
  const first = (g) => g.items.map((i) => String(i.at || '')).sort()[0];
  groups.sort((a, b) => allBought(a) - allBought(b) || first(a).localeCompare(first(b)));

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

  return { groups, chipIn, given, open: items.filter((i) => !i.bought).length, done: items.filter((i) => i.bought).length };
}
