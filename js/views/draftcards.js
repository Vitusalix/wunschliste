// Cards for unfinished wishes at the top of "Meine Wünsche". They exist on this device only.
import { h, toast, confirmSheet, hostOf } from '../ui.js';
import { t, tn } from '../i18n.js';
import { state } from '../store.js';
import { openDrafts, loadDrafts, removeDraft } from '../drafts.js';
import { findUrl } from '../preview.js';
import { formatPrice } from '../price.js';
import { openWishForm } from './wishform.js';

let box = null;
let owner = null; // whose list: mine, or a child's I look after (025)

export function draftList(listOwner = state.me?.id) {
  owner = listOwner;
  box = h('ul', { class: 'cards drafts', 'aria-label': t('Entwürfe') });
  fill();
  return box;
}

// Redrawn on its own: redrawing the whole page would empty the quick add field.
function fill() {
  if (!box || !state.me) return;
  box.replaceChildren(...openDrafts(owner, state.wishes).map(draftCard));
}
addEventListener('wishlist-drafts', fill);

function draftCard(draft) {
  const name = draft.title.trim() || hostOf(findUrl(draft.url) || '') || draft.note.trim().slice(0, 60) || t('Noch ohne Namen');
  const price = draft.price.trim() && (formatPrice(draft.price, draft.currency) || draft.price.trim());
  return h('li', { class: 'card draft' },
    h('button', { class: 'draft-open', type: 'button', onClick: () => open(draft.id) },
      h('span', { class: 'draft-tag' }, t('Entwurf')),
      h('span', { class: 'wish-title' }, draft.favorite ? h('span', { class: 'fav', title: t('Herzenswunsch') }, '★') : null, name),
      price ? h('span', { class: 'wish-price' }, price) : null,
      draft.photos ? h('span', { class: 'muted small' }, tn(draft.photos, '{n} Foto bitte neu wählen', '{n} Fotos bitte neu wählen')) : null,
      h('span', { class: 'draft-more' }, t('Weiter bearbeiten'))),
    h('button', { class: 'btn danger-ghost small', type: 'button', 'aria-label': t('Entwurf {name} löschen', { name }),
      onClick: () => discard(draft.id, name) }, t('Löschen')));
}

// Read again: the card may be older than what is stored by now.
function open(id) {
  const draft = loadDrafts(owner).find((d) => d.id === id);
  if (draft) openWishForm(null, { draft, owner });
  else fill();
}

async function discard(id, name) {
  if (!await confirmSheet(t('Entwurf löschen?'), t('„{name}“ ist noch nicht auf deiner Liste und ist danach weg.', { name }), t('Löschen'), true)) return;
  removeDraft(owner, id);
  fill();
  toast(t('Entwurf gelöscht'));
}
