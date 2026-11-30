// "Meine Wünsche": the owner edits their list and never sees reservations.
import { h, icon, safeUrl, hostOf, toast } from '../ui.js';
import { personal, OWN_LINK } from '../ownlink.js';
import { state, openWishesOf } from '../store.js';
import { wishCover } from '../images.js';
import { openGallery } from '../gallery.js';
import { findUrl } from '../preview.js';
import { shownPrice } from '../price.js';
import { openWishForm } from './wishform.js';
import { openImport } from './import.js';
import { draftList } from './draftcards.js';

export { openWishForm };

// Every refresh (once a minute and whenever somebody changes something) only replaces the cards: redrawing the quick
// add field would take the text and the keyboard away from a person who is typing. That is what node.refresh is for;
// a property, so that a cached older app.js still gets the plain node it expects.
export function renderMyList() {
  let parts = [draftList(), wishList()];
  const node = h('div', { class: 'page' },
    h('header', { class: 'page-head' },
      h('a', { class: 'back', href: '#/' }, icon('back'), 'Übersicht'),
      h('h1', null, 'Meine Wünsche')),
    h('p', { class: 'secret-note' }, icon('lock'),
      'Was die anderen davon besorgen, bleibt für dich geheim. So bleibt es eine Überraschung.'),
    quickAdd(),
    h('button', { class: 'btn ghost wide on-dark', type: 'button', onClick: () => openImport() },
      'Ganze Liste übernehmen (aus Docs, Word, Notizen)'),
    parts);
  node.refresh = () => {
    const fresh = [draftList(), wishList()];
    parts.forEach((part, i) => part.replaceWith(fresh[i]));
    parts = fresh;
  };
  return node;
}

function wishList() {
  const wishes = openWishesOf(state.me.id);
  return wishes.length
    ? h('ul', { class: 'cards' }, wishes.map(ownWishCard))
    : h('div', { class: 'empty' },
      h('p', { class: 'empty-title' }, 'Noch keine Wünsche'),
      h('p', null, 'Füg oben einfach einen Link aus einem Shop ein. Name, Preis und Bild kommen dann von selbst.'));
}

// What is in the quick add field also survives a look at another screen.
let typed = { owner: null, text: '' };

// One field for everything: a shop link opens the form already filled in, plain text becomes the name.
function quickAdd() {
  const owner = state.me.id;
  const input = h('input', { class: 'quick-input', autocomplete: 'off', enterkeyhint: 'go',
    value: typed.owner === owner ? typed.text : '',
    placeholder: 'Link einfügen oder Wunsch eintippen', 'aria-label': 'Neuer Wunsch' });
  input.addEventListener('input', () => { typed = { owner, text: input.value }; });
  const go = h('button', { class: 'btn primary icon-only', type: 'submit', 'aria-label': 'Hinzufügen' }, icon('plus'));
  const form = h('form', { class: 'quick-add' }, input, go);
  const open = () => {
    const text = input.value.trim();
    const url = findUrl(text);
    input.value = '';
    typed = { owner, text: '' };
    if (personal(text)) toast(OWN_LINK, 'error');
    else if (url) openWishForm(null, { url, title: text.replace(url, '').trim() });
    else openWishForm(null, { title: text });
  };
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    open();
  });
  // A pasted link opens the form right away.
  input.addEventListener('paste', () => setTimeout(() => {
    if (findUrl(input.value)) open();
  }, 0));
  return form;
}

function ownWishCard(wish) {
  const url = safeUrl(wish.url);
  return h('li', { class: 'card wish' },
    wishCover(wish, openGallery),
    h('div', { class: 'wish-body' },
      h('div', { class: 'wish-title' }, wish.favorite ? h('span', { class: 'fav', title: 'Herzenswunsch' }, '★') : null,
        wish.title),
      wish.price ? h('div', { class: 'wish-price' }, shownPrice(wish.price)) : null,
      wish.note ? h('p', { class: 'wish-note' }, wish.note) : null,
      h('div', { class: 'row wrap' },
        url ? h('a', { class: 'btn ghost small', href: url, target: '_blank', rel: 'noopener noreferrer' },
          icon('link'), hostOf(url)) : null,
        h('button', { class: 'btn ghost small', type: 'button', onClick: () => openWishForm(wish) }, 'Bearbeiten'))));
}
