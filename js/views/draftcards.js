// Cards for unfinished wishes at the top of "Meine Wünsche". They exist on this device only.
import { h, toast, confirmSheet, hostOf, plural } from '../ui.js';
import { state } from '../store.js';
import { openDrafts, loadDrafts, removeDraft } from '../drafts.js';
import { findUrl } from '../preview.js';
import { formatPrice } from '../price.js';
import { openWishForm } from './wishform.js';

let box = null;

export function draftList() {
  box = h('ul', { class: 'cards drafts', 'aria-label': 'Entwürfe' });
  fill();
  return box;
}

// Redrawn on its own: redrawing the whole page would empty the quick add field.
function fill() {
  if (!box || !state.me) return;
  box.replaceChildren(...openDrafts(state.me.id, state.wishes).map(draftCard));
}
addEventListener('wishlist-drafts', fill);

function draftCard(draft) {
  const name = draft.title.trim() || hostOf(findUrl(draft.url) || '') || draft.note.trim().slice(0, 60) || 'Noch ohne Namen';
  const price = draft.price.trim() && (formatPrice(draft.price, draft.currency) || draft.price.trim());
  return h('li', { class: 'card draft' },
    h('button', { class: 'draft-open', type: 'button', onClick: () => open(draft.id) },
      h('span', { class: 'draft-tag' }, 'Entwurf'),
      h('span', { class: 'wish-title' }, draft.favorite ? h('span', { class: 'fav', title: 'Herzenswunsch' }, '★') : null, name),
      price ? h('span', { class: 'wish-price' }, price) : null,
      draft.photos ? h('span', { class: 'muted small' }, `${plural(draft.photos, 'Foto', 'Fotos')} bitte neu wählen`) : null,
      h('span', { class: 'draft-more' }, 'Weiter bearbeiten')),
    h('button', { class: 'btn danger-ghost small', type: 'button', 'aria-label': `Entwurf ${name} löschen`,
      onClick: () => discard(draft.id, name) }, 'Löschen'));
}

// Read again: the card may be older than what is stored by now.
function open(id) {
  const draft = loadDrafts(state.me.id).find((d) => d.id === id);
  if (draft) openWishForm(null, { draft });
  else fill();
}

async function discard(id, name) {
  if (!await confirmSheet('Entwurf löschen?', `„${name}“ ist noch nicht auf deiner Liste und ist danach weg.`, 'Löschen', true)) return;
  removeDraft(state.me.id, id);
  fill();
  toast('Entwurf gelöscht');
}
