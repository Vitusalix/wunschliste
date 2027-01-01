// The small bar at the top of the overview on a phone (Vitus 01.01.2027: variant 2B): only what is open right now.
// Nothing open: no bar. "Meine Wünsche" and "Chats" are in the bar at the bottom, the way to the money also under "Mehr".
import { h, icon } from '../ui.js';
import { t, tn } from '../i18n.js';
import { state, totalUnread, directUnread, canBuy, myShopping } from '../store.js';
import { moneyOf, euro } from '../split.js';

const chip = (href, sign, big, small) => h('a', { class: 'strip-item', href },
  h('span', { class: 'strip-big' }, icon(sign), big), h('span', { class: 'strip-small' }, small));

export function openStrip() {
  const unread = totalUnread();
  const toBuy = canBuy() ? myShopping().open : 0; // only with ticks (027), or the number could never go down
  const { pay, get } = moneyOf(state.pots, state.me.id);
  const sum = (list) => list.reduce((s, p) => s + p.open, 0);
  const items = [
    unread ? chip(directUnread() === unread ? '#/chats/zwei' : '#/chats', 'chat', String(unread), tn(unread, 'neue Nachricht', 'neue Nachrichten')) : null,
    toBuy ? chip('#/einkauf', 'cart', String(toBuy), t('noch zu kaufen')) : null,
    sum(pay) ? chip('#/geld', 'euro', euro(sum(pay)), t('zahlst du noch'))
      : sum(get) ? chip('#/geld', 'euro', euro(sum(get)), t('bekommst du noch')) : null,
  ].filter(Boolean);
  return items.length ? h('nav', { class: 'strip', 'aria-label': t('Was offen ist') }, items) : null;
}
