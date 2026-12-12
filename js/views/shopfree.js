// "Noch frei bei den anderen" at the bottom of the shopping list (#/einkauf; Vitus 12.12.: variant A, so the budget
// stays in sight while choosing): for everyone I share a group with, how many wishes nobody takes care of yet, with
// the way to their list. Who has nothing free left stands there quietly with a tick. Counted as on the overview
// (js/shopping.js stillFree); the order is the overview's and never changes. I am never in it myself.
import { h, avatar } from '../ui.js';
import { t, tn } from '../i18n.js';
import { others, openWishesOf, reservationOf, caresFor } from '../store.js';
import { stillFree } from '../shopping.js';

export function freeSection() {
  const people = others();
  if (!people.length) return null;
  const counts = stillFree(people, openWishesOf, (w) => Boolean(reservationOf(w.id)));
  return h('section', { class: 'group shop-free' },
    h('h2', null, t('Noch frei bei den anderen')),
    h('p', { class: 'shop-free-note' }, t('Wünsche, die noch niemand besorgt.')),
    h('ul', { class: 'cards shop-free-list' }, people.map((p, i) => row(p, counts[i]))));
}

function row(p, { total, free }) {
  const quiet = !free; // no wishes yet, or all of them taken
  const care = caresFor(p.id);
  const meta = !total ? t('noch keine Wünsche')
    : !free ? `${t('alles vergeben ✓')} · ${tn(total, '{n} Wunsch', '{n} Wünsche')}`
      : [tn(total, '{free} von {n} Wunsch noch frei', '{free} von {n} Wünschen noch frei', { free }),
        care ? t('du pflegst die Liste') : null].filter(Boolean).join(' · ');
  const pct = total ? Math.round((free / total) * 100) : 0;
  return h('li', null,
    h('a', { class: `card shop-free-row${quiet ? ' is-quiet' : ''}${total ? '' : ' is-empty'}`,
      href: care ? `#/p/${p.id}/pflegen` : `#/p/${p.id}` },
    avatar(p.display_name, 'small', p.photo_path),
    h('span', { class: 'grow' },
      h('span', { class: 'shop-free-name' }, p.display_name),
      h('span', { class: 'shop-meta' }, meta),
      quiet ? null : h('span', { class: 'progress', 'aria-hidden': 'true' }, h('span', { style: `--p:${pct}%` }))),
    quiet ? null : h('span', { class: 'shop-free-count', 'aria-hidden': 'true' }, t('{n} frei', { n: free })),
    h('span', { class: 'shop-arrow', 'aria-hidden': 'true' }, '›')));
}
