// "Alles verschenkt?" after Christmas (js/givencheck.js says when and about what): a card on the overview and a sheet
// with everything I got for others, ticked off as given in one go. The same set_gifted / gift_gifted as a single tap on
// "Ist verschenkt". A wish then leaves the list of the person it is for, so what is not handed over yet must not be ticked.
import { t, tn } from '../i18n.js';
import { h, icon, busy, toast, sheet } from '../ui.js';
import { state, nameOf, actions, myShopping } from '../store.js';
import { givenItems, givenDue, givenLater, startsTicked } from '../givencheck.js';

const items = () => givenItems(myShopping().groups);
const quiet = (days) => givenLater({ person: state.me.id, days });

export const givenOpen = () => givenDue({ person: state.me.id, items: items() });

// The card, or null when there is nothing to ask.
export function givenCard() {
  if (!givenOpen()) return null;
  const list = items();
  const card = h('section', { class: 'card yearcheck', 'aria-labelledby': 'given-title' },
    h('span', { class: 'tile-icon' }, icon('gift')),
    h('div', { class: 'yearcheck-text' },
      h('h2', { class: 'card-title', id: 'given-title' }, t('Alles verschenkt?')),
      h('p', { class: 'muted small' }, tn(list.length, 'Du hast {n} Geschenk besorgt. Hak ab, was übergeben ist, dann verschwindet es von den Listen.',
        'Du hast {n} Geschenke besorgt. Hak ab, was übergeben ist, dann verschwindet es von den Listen.'))),
    h('div', { class: 'row' },
      h('button', { class: 'btn primary small', type: 'button', onClick: openGiven }, t('Abhaken')),
      h('button', { class: 'btn ghost small', type: 'button', onClick: () => { quiet(3); card.remove(); } }, t('Später'))));
  return card;
}

const said = (n) => tn(n, '{n} Geschenk als verschenkt markiert', '{n} Geschenke als verschenkt markiert');

async function undo(list) {
  const failed = await busy(null, () => actions.setGivenAll(list, false));
  if (failed === undefined) return;
  toast(failed ? t('Nicht alles ging zurück. Schau bitte nochmal in die Listen.') : t('Wieder zurückgenommen'), failed ? 'error' : undefined);
}

function openGiven() {
  const list = items();
  const ticked = startsTicked(list);
  return sheet(t('Was ist verschenkt?'), (close) => {
    const rows = list.map((item, i) => ({ item, box: h('input', { type: 'checkbox', checked: ticked[i] }) }));
    const picked = () => rows.filter((row) => row.box.checked).map((row) => row.item);
    const go = h('button', { class: 'btn primary', type: 'submit' });
    const update = () => {
      const n = picked().length;
      go.textContent = t('{n} verschenkt', { n });
      go.disabled = !n;
    };
    rows.forEach((row) => row.box.addEventListener('input', update));
    update();
    const form = h('form', { class: 'stack', novalidate: true },
      h('div', { class: 'yearcheck-list' }, rows.map(({ item, box }) => h('label', { class: 'check yearcheck-row' }, box,
        h('span', { class: 'grow' }, h('span', { class: 'yearcheck-name' }, item.title),
          h('span', { class: 'muted small' }, t('für {name}', { name: nameOf(item.recipient) })))))),
      h('p', { class: 'muted small' }, ticked.every(Boolean) ? t('Alles ist schon angehakt. Nimm weg, was noch nicht übergeben ist.')
        : t('Angehakt ist, was du als gekauft markiert hast. Hak nur an, was schon übergeben ist.')),
      h('div', { class: 'row end' }, go));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const given = picked();
      if (!given.length) return;
      if (given.length < list.length) quiet(7); // before the reload draws the overview again: the rest is asked about later
      busy(go, async () => {
        const failed = await actions.setGivenAll(given, true);
        close(true);
        if (failed) toast(tn(given.length - failed, '{n} Geschenk markiert, {failed} ging nicht. Schau bitte nochmal in die Listen.',
          '{n} Geschenke markiert, {failed} ging nicht. Schau bitte nochmal in die Listen.', { failed }), 'error');
        else toast(said(given.length), 'info', { label: t('Rückgängig'), run: () => undo(given) });
      });
    });
    return form;
  });
}
