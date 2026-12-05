// "Was zahle ich an wen" (#/geld): every shared present I am part of, line by line, per person. Never set off against
// each other (Vitus, 05.12.). Either side ticks a line off as paid.
import { h, icon, busy } from '../ui.js';
import { state, nameOf, wishById, actions } from '../store.js';
import { moneyOf, euro } from '../split.js';
import { t } from '../i18n.js';

// What a pot is for: "Lego für Anna"
function what(pot) {
  const gift = pot.gift_id && state.gifts.find((g) => g.id === pot.gift_id);
  const wish = pot.wish_id && wishById(pot.wish_id);
  const title = gift?.title || wish?.title || t('Geschenk');
  const forWhom = gift?.recipient_id || wish?.owner_id;
  return forWhom ? t('{title} für {name}', { title, name: nameOf(forWhom) }) : title;
}

// Is there anything to show on the overview at all.
export function hasMoney() {
  const { pay, get } = moneyOf(state.pots, state.me.id);
  return pay.length + get.length > 0 || state.pots.some((p) => p.payer_id === state.me.id);
}

// What is still open, for the tile on the overview: "Du zahlst 20 € · du bekommst 13,33 €"
export function moneyMeta() {
  const { pay, get } = moneyOf(state.pots, state.me.id);
  const sum = (list) => list.reduce((s, p) => s + p.open, 0);
  const parts = sum(pay)
    ? [t('Du zahlst {amount}', { amount: euro(sum(pay)) }), sum(get) ? t('du bekommst {amount}', { amount: euro(sum(get)) }) : '']
    : [sum(get) ? t('Du bekommst {amount}', { amount: euro(sum(get)) }) : ''];
  return parts.some(Boolean) ? parts.filter(Boolean).join(' · ') : t('Alles bezahlt');
}

function line(item, person) {
  const box = h('input', { type: 'checkbox', checked: Boolean(item.settled_at) });
  box.addEventListener('change', async () => {
    const want = box.checked;
    const done = await busy(box, async () => { await actions.settleShare(item.pot.id, person, want); return true; });
    if (!done) box.checked = !want; // failed: show what is really saved
  });
  return h('li', { class: `money-line${item.settled_at ? ' done' : ''}` },
    h('label', { class: 'check' }, box,
      h('span', { class: 'grow' }, what(item.pot)),
      h('span', { class: 'money-cents' }, euro(item.cents))));
}

function group(entry, pay) {
  const who = nameOf(entry.person_id);
  return h('li', { class: 'card money-card' },
    h('div', { class: 'money-head' },
      h('span', { class: 'card-title' }, pay ? t('An {name}', { name: who }) : t('Von {name}', { name: who })),
      h('span', { class: entry.open ? 'money-open' : 'muted' }, entry.open ? t('{amount} offen', { amount: euro(entry.open) }) : t('alles bezahlt'))),
    h('ul', { class: 'money-lines' }, entry.lines.map((item) => line(item, pay ? state.me.id : entry.person_id))));
}

export function renderMoney() {
  const { pay, get } = moneyOf(state.pots, state.me.id);
  return h('div', { class: 'page' },
    h('header', { class: 'page-head' },
      h('a', { class: 'back', href: '#/' }, icon('back'), t('Übersicht')),
      h('h1', null, t('Was zahle ich an wen'))),
    h('p', { class: 'secret-note' }, icon('lock'), t('Wer beschenkt wird, sieht nichts davon. Haken setzen dürft ihr beide: wer zahlt und wer bekommt.')),
    pay.length || get.length ? null : h('div', { class: 'empty' }, h('p', { class: 'empty-title' }, t('Noch nichts zu teilen')),
      h('p', null, t('Wer etwas besorgt, tippt auf der Karte auf „Kosten teilen“. Die anderen tippen dort „Ich bin dabei“.'))),
    pay.length ? h('section', { class: 'group' }, h('h2', null, t('Du zahlst')), h('ul', { class: 'cards' }, pay.map((e) => group(e, true)))) : null,
    get.length ? h('section', { class: 'group' }, h('h2', null, t('Du bekommst')), h('ul', { class: 'cards' }, get.map((e) => group(e, false)))) : null);
}
