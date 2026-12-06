// "Meine Wünsche": the owner edits their list and never sees reservations. The same screen is "Pflegen" for the list of a
// child I look after (025): there I see what is taken already, as on the giver side, so I do not delete it by mistake.
import { h, icon, safeUrl, hostOf, toast } from '../ui.js';
import { personal, OWN_LINK } from '../ownlink.js';
import { state, openWishesOf, person, reservationOf } from '../store.js';
import { wishCover } from '../images.js';
import { openGallery } from '../gallery.js';
import { findUrl } from '../preview.js';
import { shownPrice } from '../price.js';
import { openWishForm } from './wishform.js';
import { openImport } from './import.js';
import { draftList } from './draftcards.js';
import { wishSection, isSlim, slimRow, wishNo, detailTitle } from '../listbar.js';
import { orTitle } from '../orview.js';
import { orSiblings } from '../orgroup.js';
import { photoButton } from './photoform.js';
import { listHeader } from './list.js';
import { careNote, takenPill } from './care.js';
import { t } from '../i18n.js';

export { openWishForm };

// Every refresh (once a minute and whenever somebody changes something) only replaces the cards: redrawing the quick
// add field would take the text and the keyboard away from a person who is typing. That is what node.refresh is for;
// a property, so that a cached older app.js still gets the plain node it expects.
export function renderMyList(owner = state.me.id) {
  const child = owner !== state.me.id ? person(owner) : null;
  const cards = cardsOf(owner);
  let drafts = draftList(owner);
  const list = wishSection(openWishesOf(owner), cards.list, { key: owner, detail: cards.detail, groupHead: cards.groupHead });
  const empty = emptyNote();
  const node = h('div', { class: 'page desk-list' },
    child ? listHeader(child, 'care', photoButton(child.id)) : h('header', { class: 'page-head' },
      h('a', { class: 'back', href: '#/' }, icon('back'), t('Übersicht')),
      h('div', { class: 'title-row' }, photoButton(), h('h1', null, t('Meine Wünsche')))),
    child ? careNote(child) : h('p', { class: 'secret-note' }, icon('lock'),
      t('Was die anderen davon besorgen, bleibt für dich geheim. So bleibt es eine Überraschung.')),
    quickAdd(owner),
    child ? null : h('button', { class: 'btn ghost wide on-dark', type: 'button', onClick: () => openImport() },
      t('Ganze Liste übernehmen (aus Docs, Word, Notizen)')),
    drafts, list, empty);
  const fill = () => {
    const wishes = openWishesOf(owner);
    empty.hidden = wishes.length > 0;
    list.fill(wishes);
  };
  node.refresh = () => {
    const fresh = draftList(owner);
    drafts.replaceWith(fresh);
    drafts = fresh;
    fill();
    list.refocus?.();
  };
  empty.hidden = openWishesOf(owner).length > 0;
  return node;
}

// The cards of one list. On a child's list each one also says whether someone is getting it already.
function cardsOf(owner) {
  const care = owner !== state.me.id;
  const taken = (wish) => (care ? takenPill(reservationOf(wish.id)) : null);
  const inShownGroup = (wish) => orSiblings(openWishesOf(owner), wish).length > 0;
  const details = (wish) => {
    const url = safeUrl(wish.url);
    return [
      taken(wish),
      wish.note ? h('p', { class: 'wish-note' }, wish.note) : null,
      h('div', { class: 'row wrap' },
        url ? h('a', { class: 'btn ghost small', href: url, target: '_blank', rel: 'noopener noreferrer' },
          icon('link'), hostOf(url)) : null,
        h('button', { class: 'btn ghost small', type: 'button', onClick: () => openWishForm(wish) }, t('Bearbeiten')),
        inShownGroup(wish) ? null : orButton(wish, wish.title, owner)),
    ];
  };
  const card = (wish, n) => h('li', { class: 'card wish' },
    wishCover(wish, openGallery),
    h('div', { class: 'wish-body' },
      h('div', { class: 'wish-title' }, wishNo(n),
        wish.favorite ? h('span', { class: 'fav', title: t('Herzenswunsch') }, '★') : null, wish.title),
      wish.price ? h('div', { class: 'wish-price' }, shownPrice(wish.price)) : null,
      details(wish)));
  return {
    list: (wishes) => wishes.map((wish, i) => (isSlim()
      ? slimRow(wish, i + 1, { body: () => [wishCover(wish, openGallery), details(wish)] }) // name and price are in the row
      : card(wish, i + 1))),
    // Wide screen: the chosen wish on the right. No chat here; on the own list no status either, the owner must not see it.
    detail: (wish, n) => [wishCover(wish, openGallery),
      h('div', { class: 'detail-text' }, detailTitle(wish, n),
        wish.price ? h('div', { class: 'wish-price' }, shownPrice(wish.price)) : null, details(wish))],
    groupHead: (wishes) => orButton(wishes[0], orTitle(wishes), owner),
  };
}

const emptyNote = () => h('div', { class: 'empty' },
  h('p', { class: 'empty-title' }, t('Noch keine Wünsche')),
  h('p', null, t('Füg oben einfach einen Link aus einem Shop ein. Name, Preis und Bild kommen dann von selbst.')));

// What is in the quick add field also survives a look at another screen.
let typed = { owner: null, text: '' };

// One field for everything: a shop link opens the form already filled in, plain text becomes the name.
function quickAdd(owner) {
  const input = h('input', { class: 'quick-input', autocomplete: 'off', enterkeyhint: 'go',
    value: typed.owner === owner ? typed.text : '',
    placeholder: t('Link oder Wunsch tippen'), 'aria-label': t('Neuer Wunsch') }); // short: whole even on a 320 px phone
  input.addEventListener('input', () => { typed = { owner, text: input.value }; });
  const go = h('button', { class: 'btn primary icon-only', type: 'submit', 'aria-label': t('Hinzufügen') }, icon('plus'));
  const form = h('form', { class: 'quick-add' }, input, go);
  const open = () => {
    const text = input.value.trim();
    const url = findUrl(text);
    input.value = '';
    typed = { owner, text: '' };
    if (personal(text)) toast(t(OWN_LINK), 'error');
    else if (url) openWishForm(null, { url, title: text.replace(url, '').trim(), owner });
    else openWishForm(null, { title: text, owner });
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

// "+ Oder …": another wish of which one is enough. In a group the button stands once above it, otherwise at each wish.
const orButton = (wish, title, owner) => h('button', { class: 'btn ghost small or-add', type: 'button',
  'aria-label': t('Andere Möglichkeit zu „{title}“', { title }), onClick: () => openWishForm(null, { orWith: wish, owner }) },
icon('plus'), t('Oder …'));
