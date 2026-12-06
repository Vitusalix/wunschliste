// How or-groups are shown: several wishes of which one is enough ("Teekanne blau oder grün"). Each one is an ordinary
// wish; wishes with the same wishes.or_group (migration 015) belong together. Joining and leaving: js/orgroup.js and
// actions.joinOr/leaveOr in js/store.js (06). Pure functions: node js/orview.test.mjs
// Nothing in here looks at reservations, except tally(), which gets them handed in and is only called on someone else's list.

import { t } from './i18n.js';

export const groupOf = (wish) => (typeof wish?.or_group === 'string' && wish.or_group) || null;

// The sorted wishes as blocks: { group: null, wishes: [one] } or { group, wishes: [two or more] }. A group stands where its
// first wish stands, its wishes keep the order of the sorting. A group with one wish left in the list is an ordinary wish.
export function arrange(sorted) {
  const count = new Map();
  for (const wish of sorted) {
    const group = groupOf(wish);
    if (group) count.set(group, (count.get(group) || 0) + 1);
  }
  const blocks = [];
  const at = new Map();
  for (const wish of sorted) {
    const group = groupOf(wish);
    if (!group || count.get(group) < 2) {
      blocks.push({ group: null, wishes: [wish] });
      continue;
    }
    if (!at.has(group)) {
      at.set(group, blocks.length);
      blocks.push({ group, wishes: [] });
    }
    blocks[at.get(group)].wishes.push(wish);
  }
  return blocks;
}

// The wishes in the order they are shown, numbered one after the other.
export const flatten = (blocks) => blocks.flatMap((block) => block.wishes);

// "X von Y Wünschen schon vergeben": a group counts once, and as taken as soon as one of its wishes is. The same count
// everywhere (overview, list); without isTaken (the own list) only how many there are, nothing about reservations.
export function tally(blocks, isTaken = () => false) {
  const taken = blocks.filter((block) => block.wishes.some(isTaken)).length;
  return { taken, total: blocks.length };
}

// How many wishes a list has, a group counted once.
export const wishCount = (wishes) => arrange(wishes).length;

// What a group says to those who give, from the reservations of its wishes (who: reserver id per taken wish).
export function groupState(who, me) {
  const taken = who.filter(Boolean);
  if (!taken.length) return { kind: 'free', mine: false, other: null, count: 0 };
  const mine = taken.includes(me);
  return { kind: mine ? 'mine' : 'taken', mine, other: taken.find((id) => id !== me) || null, count: taken.length };
}

// "A oder B" for headings and labels, short enough for one line.
export function orTitle(wishes, max = 60) {
  const text = wishes.map((wish) => wish.title || '').join(` ${t('oder')} `);
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}
