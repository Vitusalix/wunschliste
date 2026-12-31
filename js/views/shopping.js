// "Einkaufsliste" (#/einkauf, a tab of its own; Vitus 08.12.: variant A with a budget): everything I take care of, by
// the person it is for, with a tick "gekauft" (027) and what it costs me (views/shopcost.js, 029), all of it only for
// me. What it lists: js/shopping.js. The people the presents are for never see any of it.
// Ticking off moves nothing (Vitus 08.12.): it only looks quieter. People whose presents are all bought start folded
// when the page opens, never while ticking. At the bottom: what is still free on the lists of the others (shopfree.js).
import { h, icon, avatar, busy, safeUrl, hostOf, toast, friendlyError } from '../ui.js';
import { t } from '../i18n.js';
import { nameOf, person, actions, canBuy, canPrice, myShopping, state } from '../store.js';
import { potSummary } from './pot.js';
import { euro } from '../split.js';
import { costCard, priceButton, personBudgetButton } from './shopcost.js';
import { freeSection } from './shopfree.js';

const folded = new Set(); // person ids folded on this visit of the page

export function renderShopping() {
  const list = myShopping();
  const total = list.open + list.done;
  if (!document.querySelector('main .page.shopping')) { // a new visit, not a redraw after a tick
    folded.clear();
    if (canBuy()) list.groups.filter((g) => g.items.every((i) => i.bought)).forEach((g) => folded.add(g.personId));
  }
  return h('div', { class: 'page shopping' },
    h('header', { class: 'page-head' }, h('h1', null, t('Einkaufsliste'))),
    h('p', { class: 'secret-note' }, icon('lock'), t('Alles, was du besorgst. Wer beschenkt wird, sieht nichts davon.')),
    total || list.chipIn.length ? costCard(list) : null,
    total ? null : h('div', { class: 'empty' }, h('p', { class: 'empty-title' }, t('Noch nichts zu besorgen')),
      h('p', null, t('Tippe auf der Liste von jemandem auf „Ich besorge das“. Dann steht es hier.'))),
    list.groups.map(group),
    list.chipIn.length ? h('section', { class: 'group' }, h('h2', null, t('Du gibst dazu')),
      h('ul', { class: 'cards' }, list.chipIn.map(chipInCard))) : null,
    list.given.length ? h('details', { class: 'gifted shop-given' },
      h('summary', null, t('Schon verschenkt ({n})', { n: list.given.length })),
      h('ul', { class: 'shop-given-list' }, list.given.map((item) =>
        h('li', null, t('{title} für {name}', { title: item.title, name: nameOf(item.recipient) }))))) : null,
    freeSection());
}

function group({ personId, items, cents }) {
  const who = person(personId);
  const open = items.filter((i) => !i.bought).length;
  const isFolded = folded.has(personId);
  const listId = `shop-${personId}`;
  const status = canBuy() ? (open ? t('{open} von {n} noch offen', { open, n: items.length }) : t('alles gekauft')) : null;
  const fold = h('button', { class: 'shop-fold', type: 'button', 'aria-expanded': String(!isFolded), 'aria-controls': listId,
    onClick: () => {
      const now = !folded.has(personId);
      if (now) folded.add(personId); else folded.delete(personId);
      fold.setAttribute('aria-expanded', String(!now));
      fold.closest('.shop-group').querySelector('.cards').hidden = now;
      fold.querySelector('.shop-fold-arrow').textContent = now ? '▸' : '▾';
    } },
  h('span', { 'aria-hidden': 'true' }, avatar(who?.display_name || '?', 'small', who?.photo_path)),
  h('span', { class: 'shop-head-text' }, h('span', { class: 'shop-head-name' }, t('Für {name}', { name: nameOf(personId) })),
    status ? h('span', { class: 'shop-meta' }, status) : null),
  headSum(personId, cents),
  h('span', { class: 'shop-fold-arrow', 'aria-hidden': 'true' }, isFolded ? '▸' : '▾'));
  return h('section', { class: 'group shop-group' },
    h('div', { class: 'shop-head' }, h('h2', null, fold)), // not straight in .group: no ornaments around a button
    h('ul', { class: 'cards', id: listId, hidden: isFolded }, items.map(itemCard),
      who ? h('li', { class: 'shop-to-list' }, h('a', { class: 'shop-link', href: `#/p/${personId}` },
        t('Zur Liste von {name}', { name: who.display_name }), ' ›'), personBudgetButton(personId, who.display_name)) : null));
}

// "49,99 €", or with a budget for this person "49,99 € von 60 €" (red when it is more).
function headSum(personId, cents) {
  const budget = canPrice() ? state.personBudgets[personId] ?? null : null;
  if (budget == null) return cents ? h('span', { class: 'shop-head-sum' }, euro(cents)) : null;
  const over = cents - budget;
  return h('span', { class: `shop-head-sum${over > 0 ? ' is-over' : ''}` },
    t('{amount} von {budget}', { amount: euro(cents), budget: euro(budget) }),
    over > 0 ? h('span', { class: 'shop-head-over' }, t('{amount} drüber', { amount: euro(over) })) : null);
}

function itemCard(item) {
  const url = safeUrl(item.url);
  const source = { mine: t('dein Preis'), pot: t('dein Anteil') }[item.source];
  const meta = [item.kind === 'wish' ? t('Wunsch') : t('Geschenkidee'), source].filter(Boolean).join(' · ');
  const body = h('span', { class: 'shop-body' },
    h('span', { class: 'shop-title' }, item.title),
    h('span', { class: 'shop-meta' }, meta),
    item.gone ? h('span', { class: 'warn-text' }, t('{name} hat diesen Wunsch gelöscht.', { name: nameOf(item.recipient) })) : null,
    item.pot ? h('span', { class: 'shop-pot' }, potSummary(item.pot)) : null);
  const shop = url ? h('a', { class: 'btn ghost small shop-url', href: url, target: '_blank', rel: 'noopener noreferrer' }, icon('link'), hostOf(url)) : null;
  const price = priceButton(item);
  if (!canBuy()) return h('li', { class: 'card shop-item' }, h('div', { class: 'shop-line' }, h('div', { class: 'shop-row' }, body), price), shop);
  const box = h('input', { type: 'checkbox', checked: item.bought, 'aria-label': t('gekauft: {title}', { title: item.title }) });
  box.addEventListener('change', async () => {
    const want = box.checked;
    const done = await busy(box, async () => { await actions.setBought(item, want); return true; });
    if (!done) { box.checked = !want; return; } // failed: show what is really saved
    toast(want ? t('„{title}“ gekauft', { title: item.title }) : t('„{title}“ wieder offen', { title: item.title }), 'info', {
      label: t('Rückgängig'), run: () => actions.setBought(item, !want).catch((e) => toast(friendlyError(e), 'error')),
    });
  });
  return h('li', { class: `card shop-item${item.bought ? ' done' : ''}` },
    h('div', { class: 'shop-line' }, h('label', { class: 'check shop-row' }, box, body), price), shop);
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
