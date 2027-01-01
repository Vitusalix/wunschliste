// "Alle | Frei | Von mir" above somebody else's list (Vitus 01.01.2027: variant 1A). Pure: node js/listfilter.test.mjs
// Only ever used for a list I give from: the own list knows nothing about reservations.
// What is filtered are the blocks of js/orview.js, so an or-group is never torn apart and counts once, as everywhere.
import { mark } from './i18n.js';

export const FILTERS = [['all', mark('Alle')], ['free', mark('Frei')], ['mine', mark('Von mir')]];

// who(wish): the id of whoever gets it, or something falsy. An or-group is free as long as none of its wishes is taken.
export function fits(block, name, who, me) {
  if (name === 'free') return !block.wishes.some(who);
  if (name === 'mine') return block.wishes.some((wish) => who(wish) === me);
  return true;
}

export const counts = (blocks, who, me) => Object.fromEntries(
  FILTERS.map(([name]) => [name, blocks.filter((block) => fits(block, name, who, me)).length]));

// Nothing may slip away under a finger (Vitus 08.12.): what was shown since the filter was picked stays, even when it
// gets taken or given back meanwhile. kept: a Set of wish ids, which grows here.
export function visible(blocks, name, who, me, kept) {
  if (name === 'all') return blocks;
  const list = blocks.filter((block) => fits(block, name, who, me) || block.wishes.some((wish) => kept.has(wish.id)));
  list.forEach((block) => block.wishes.forEach((wish) => kept.add(wish.id)));
  return list;
}
