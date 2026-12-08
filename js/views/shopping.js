// "Einkaufsliste" (#/einkauf, a tab of its own; Vitus 08.12.: variant A): everything I take care of, by the person
// it is for, with a tick "gekauft" (027) that only I see. What it lists: js/shopping.js. The people the presents are
// for never see any of it: they get neither the reservations, nor the ideas, nor the costs, nor the ticks.
import { h, icon, avatar, busy, safeUrl, hostOf } from '../ui.js';
import { t } from '../i18n.js';
import { nameOf, person, actions, canBuy, myShopping } from '../store.js';
import { shownPrice } from '../price.js';
import { potSummary } from './pot.js';
import { euro } from '../split.js';

export function renderShopping() {
  const list = myShopping();
  const total = list.open + list.done;
  return h('div', { class: 'page shopping' },
    h('header', { class: 'page-head' }, h('h1', null, t('Einkaufsliste'))),
    h('p', { class: 'secret-note' }, icon('lock'), t('Alles, was du besorgst. Wer beschenkt wird, sieht nichts davon.')),
    canBuy() && total ? h('div', { class: 'shop-progress' },
      h('span', { class: 'progress', 'aria-hidden': 'true' }, h('span', { style: `--p:${Math.round((list.done / total) * 100)}%` })),
      h('span', null, t('{done} von {total} gekauft', { done: list.done, total }))) : null,
    total ? null : h('div', { class: 'empty' }, h('p', { class: 'empty-title' }, t('Noch nichts zu besorgen')),
      h('p', null, t('Tippe auf der Liste von jemandem auf „Ich besorge das“. Dann steht es hier.'))),
    list.groups.map(group),
    list.chipIn.length ? h('section', { class: 'group' }, h('h2', null, t('Du gibst dazu')),
      h('ul', { class: 'cards' }, list.chipIn.map(chipInCard))) : null,
    list.given.length ? h('details', { class: 'gifted shop-given' },
      h('summary', null, t('Schon verschenkt ({n})', { n: list.given.length })),
      h('ul', { class: 'shop-given-list' }, list.given.map((item) =>
        h('li', null, t('{title} für {name}', { title: item.title, name: nameOf(item.recipient) }))))) : null);
}

function group({ personId, items }) {
  const who = person(personId);
  return h('section', { class: 'group shop-group' },
    h('div', { class: 'shop-head' },
      avatar(who?.display_name || '?', 'small', who?.photo_path),
      h('h2', null, t('Für {name}', { name: nameOf(personId) })),
      who ? h('a', { class: 'shop-link', href: `#/p/${personId}` }, t('Zur Liste'), ' ›') : null),
    h('ul', { class: 'cards' }, items.map(itemCard)));
}

function itemCard(item) {
  const url = safeUrl(item.url);
  const meta = [item.kind === 'wish' ? t('Wunsch') : t('Geschenkidee'), item.price ? shownPrice(item.price) : null].filter(Boolean).join(' · ');
  const body = h('span', { class: 'shop-body' },
    h('span', { class: 'shop-title' }, item.title),
    h('span', { class: 'shop-meta' }, meta),
    item.gone ? h('span', { class: 'warn-text' }, t('{name} hat diesen Wunsch gelöscht.', { name: nameOf(item.recipient) })) : null,
    item.pot ? h('span', { class: 'shop-pot' }, potSummary(item.pot)) : null,
    item.bought ? h('span', { class: 'shop-meta' }, t('gekauft')) : null);
  const shop = url ? h('a', { class: 'btn ghost small shop-url', href: url, target: '_blank', rel: 'noopener noreferrer' }, icon('link'), hostOf(url)) : null;
  if (!canBuy()) return h('li', { class: 'card shop-item' }, h('div', { class: 'shop-row' }, body), shop);
  const box = h('input', { type: 'checkbox', checked: item.bought, 'aria-label': t('gekauft: {title}', { title: item.title }) });
  box.addEventListener('change', async () => {
    const want = box.checked;
    const done = await busy(box, async () => { await actions.setBought(item, want); return true; });
    if (!done) box.checked = !want; // failed: show what is really saved
  });
  return h('li', { class: `card shop-item${item.bought ? ' done' : ''}` }, h('label', { class: 'check shop-row' }, box, body), shop);
}

// A present someone else buys and I give money to: no tick here, what is paid is ticked under "Was zahle ich an wen".
function chipInCard(entry) {
  const what = entry.title ? t('{title} für {name}', { title: entry.title, name: nameOf(entry.recipient) }) : t('Geschenk');
  const paid = entry.settled ? t('bezahlt') : t('noch nicht bezahlt');
  return h('li', { class: 'card shop-item' },
    h('a', { class: 'shop-row shop-chip', href: '#/geld' },
      h('span', { class: 'shop-body' },
        h('span', { class: 'shop-title' }, what),
        h('span', { class: 'shop-meta' }, t('{name} kauft es · du gibst {amount} dazu · {paid}',
          { name: nameOf(entry.pot.payer_id), amount: euro(entry.cents), paid }))),
      h('span', { class: 'shop-arrow', 'aria-hidden': 'true' }, '›')));
}

