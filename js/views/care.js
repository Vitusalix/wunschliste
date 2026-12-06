// A child without a phone (025): caretakers keep the list in their own app ("Pflegen"), and as givers they see what is
// taken, like everyone else. The texts that say so, in one place.
import { h, icon } from '../ui.js';
import { t, tn } from '../i18n.js';
import { state, caretakersOf, caresFor, nameOf, reservationOf } from '../store.js';

// Names of the caretakers, me as "du" ("Mara und du").
export function careNames(childId) {
  const ids = caretakersOf(childId);
  const list = [...ids.filter((id) => id !== state.me?.id).map(nameOf), ...(ids.includes(state.me?.id) ? [t('du')] : [])];
  return list.length > 1 ? t('{some} und {last}', { some: list.slice(0, -1).join(', '), last: list[list.length - 1] }) : list[0] || '';
}

// Top of "Pflegen": whose list this is and what to watch out for.
export const careNote = (child) => h('div', { class: 'secret-note care-note' }, icon('lock'),
  h('span', null, t('Du pflegst die Liste von {name}: Wünsche eintragen, ändern, löschen. {name} sieht davon nichts.', { name: child.display_name }),
    ' ', h('strong', null, t('Unter „Wünsche“ siehst du wie alle Schenkenden, was schon besorgt wird.')),
    ' ', t('Zeig diese Seiten also nicht {name}.', { name: child.display_name })));

// On a card in "Pflegen": someone is getting this already.
export function takenPill(res) {
  if (!res) return null;
  return h('span', { class: 'pill taken small' }, icon('gift'), res.reserved_by === state.me?.id
    ? t('Besorgst du schon') : t('{name} besorgt das schon', { name: nameOf(res.reserved_by) }));
}

// Under the name on a child's list, for everybody who sees it.
export function careLine(child) {
  const count = caretakersOf(child.id).length;
  if (!count) return null;
  const vars = { name: child.display_name, who: careNames(child.id) };
  let text;
  if (caresFor(child.id)) {
    text = count === 1 ? t('{name} hat kein Handy. Die Liste pflegst du.', vars) : t('{name} hat kein Handy. Die Liste pflegen {who}.', vars);
  } else {
    text = tn(count, '{name} hat kein Handy. Die Liste pflegt {who}. {who} sieht wie alle Schenkenden, was du besorgst.',
      '{name} hat kein Handy. Die Liste pflegen {who}. Sie sehen wie alle Schenkenden, was du besorgst.', vars);
  }
  return h('p', { class: 'muted small care-line' }, text);
}

// Before changing or deleting a wish of a child that someone is getting already.
export function takenWarning(wish) {
  const res = wish && wish.owner_id !== state.me?.id ? reservationOf(wish.id) : null;
  if (!res) return null;
  return res.reserved_by === state.me?.id
    ? t('Das besorgst du schon.')
    : t('{name} besorgt das schon. Ändere nur Kleinigkeiten, sonst passt das Geschenk nicht mehr.', { name: nameOf(res.reserved_by) });
}
export function deleteText(wish, child) {
  const res = reservationOf(wish.id);
  if (!child) return t('„{title}“ wird von deiner Liste entfernt.', { title: wish.title });
  if (res && res.reserved_by !== state.me?.id) {
    return t('{name} besorgt „{title}“ schon. Löschst du den Wunsch, sieht {name} das auf der Liste.', { name: nameOf(res.reserved_by), title: wish.title });
  }
  return t('„{title}“ wird von der Liste von {name} entfernt.', { title: wish.title, name: child.display_name });
}
