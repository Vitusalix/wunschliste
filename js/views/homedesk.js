// The overview on a wide screen: one bento of tiles instead of a column. Only drawn there (js/desk.js), so that a phone
// does not load pictures it never shows.
import { h, icon, avatar, toneOf } from '../ui.js';
import { t, tn } from '../i18n.js';
import { wrapping } from '../gift.js';
import { state, others, person, nameOf, openWishesOf, reservationOf, messagesOf, unreadCount, caresFor } from '../store.js';
import { pathsOf, wishImage } from '../images.js';
import { shownPrice } from '../price.js';
import { showWish } from '../nav.js';
import { pickWish } from '../listbar.js';
import { sortWishes } from '../listview.js';
import { arrange, tally, wishCount } from '../orview.js';
import { snippet, messageText } from './chatparts.js';
import { hasMoney, moneyMeta } from './money.js';
import { yearCard } from './yearcheck.js';
import { groupBlock } from './homegroups.js';
import { newsBanner } from './news.js';

const tile = (cls, label, ...children) => h('section', { class: `card bento ${cls}` },
  label ? h('h2', { class: 'bento-label' }, label) : null, children);
const picture = (wish, cls) => (pathsOf(wish).length ? wishImage(pathsOf(wish)[0], cls) : h('span', { class: cls }, icon('gift')));

// One wish as a line: opens the list of its owner with this wish chosen.
function line(wish, right) {
  return h('button', { class: 'bento-line', type: 'button', onClick: () => {
    pickWish(wish.owner_id, wish.id);
    showWish(wish.owner_id, wish.id);
  } },
  picture(wish, 'bento-pic'),
  h('span', { class: 'bento-name' }, wish.favorite ? h('span', { class: 'fav', title: t('Herzenswunsch') }, '★ ') : null, wish.title),
  right ? h('span', { class: 'bento-right' }, right) : null);
}

function helloTile({ greeting, days, bauble }) {
  return tile('bento-hello', null,
    h('p', { class: 'hello-small' }, greeting),
    days ? h('p', { class: 'bento-big', 'aria-hidden': 'true' }, String(days)) : null,
    h('h1', null, t('Hallo {name}!', { name: state.me.display_name })), h('span', { class: 'ornament', 'aria-hidden': 'true' }, h('span', { class: 'ornament-mid' })), bauble);
}

function myTile() {
  const mine = sortWishes(openWishesOf(state.me.id));
  const seen = mine.filter((wish) => pathsOf(wish).length).slice(0, 5);
  return tile('bento-me', t('Meine Wünsche'),
    h('p', { class: 'bento-count' }, mine.length ? tn(wishCount(mine), '{n} Wunsch', '{n} Wünsche') : t('Noch leer')),
    seen.length ? h('div', { class: 'bento-pics' }, seen.map((wish) => picture(wish, 'bento-thumb'))) : null,
    h('a', { class: 'btn primary', href: '#/me' }, t('Liste öffnen')));
}

// An idea as a line: opens the list of the person it is for, where the ideas are.
function ideaLine(gift) {
  return h('button', { class: 'bento-line', type: 'button', onClick: () => { location.hash = `#/p/${gift.recipient_id}`; } },
    picture(gift, 'bento-pic'), h('span', { class: 'bento-name' }, gift.title),
    h('span', { class: 'bento-right' }, t('Idee · {name}', { name: nameOf(gift.recipient_id) })));
}

function getTile() {
  const got = others().flatMap((p) => openWishesOf(p.id)).filter((wish) => reservationOf(wish.id)?.reserved_by === state.me.id);
  const ideas = state.gifts.filter((g) => g.buyer_id === state.me.id && !g.gifted_at); // ideas I get (016)
  return tile('bento-get', t('Das besorgst du'), got.length || ideas.length
    ? h('div', { class: 'bento-lines' }, got.map((wish) => line(wish, nameOf(wish.owner_id))), ideas.map(ideaLine))
    : h('p', { class: 'muted' }, t('Noch nichts. Such dir in einer Liste etwas aus.')),
  hasMoney() ? h('a', { class: 'btn ghost small', href: '#/geld' }, icon('euro'), t('Was zahle ich an wen · {meta}', { meta: moneyMeta() })) : null);
}

function personTile(p) {
  const open = openWishesOf(p.id);
  const { taken, total } = tally(arrange(open), (wish) => Boolean(reservationOf(wish.id))); // an or-group counts once
  const free = sortWishes(open, 'fav').filter((wish) => !reservationOf(wish.id)).slice(0, 3);
  const unread = unreadCount(p.id);
  return tile(`bento-person package ${toneOf(p.display_name)}`, null, wrapping(),
    h('a', { class: 'bento-head', href: caresFor(p.id) ? `#/p/${p.id}/pflegen` : `#/p/${p.id}` }, avatar(p.display_name, '', p.photo_path),
      h('span', { class: 'bento-who' }, p.display_name,
        caresFor(p.id) ? h('span', { class: 'pill care small' }, icon('pen'), t('du pflegst die Liste')) : null), // 025
      unread ? h('span', { class: 'badge', title: t('neue Nachrichten') }, icon('chat'), String(unread)) : null,
      h('span', { class: 'chev', 'aria-hidden': 'true' }, '›')),
    open.length ? h('div', { class: 'bento-state' },
      h('span', { class: 'progress', 'aria-hidden': 'true' }, h('span', { style: `--p:${Math.round((taken / total) * 100)}%` })),
      h('span', { class: 'muted small' }, t('{taken} von {total} vergeben', { taken, total }))) : null,
    open.length
      ? h('div', { class: 'bento-lines' }, free.length ? free.map((wish) => line(wish, wish.price ? shownPrice(wish.price) : ''))
        : h('p', { class: 'muted small' }, t('Alles schon vergeben.')))
      : h('p', { class: 'muted small' }, t('Noch keine Wünsche')));
}

function chatTile() {
  const last = others().flatMap((p) => messagesOf(p.id)).filter((m) => m.author_id !== state.me.id)
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).slice(0, 4);
  return tile('bento-chat', t('Letzte Nachrichten'), last.length
    ? h('div', { class: 'bento-talk' }, last.map((m) => h('a', { class: 'bento-msg', href: `#/p/${m.list_owner_id}/chat` },
      h('span', { class: 'muted small' }, t('Liste von {name}', { name: person(m.list_owner_id)?.display_name || t('jemand') })),
      h('span', null, h('strong', null, `${nameOf(m.author_id)}: `), snippet(messageText(m), 90)))))
    : h('p', { class: 'muted' }, t('Noch keine Nachrichten.')));
}

// groups: [{ title, people }] as on the phone; hello: { greeting, days, bauble }
export function renderHomeDesk(groups, hello) {
  return h('div', { class: 'page desk-home' },
    newsBanner(),
    yearCard(),
    h('div', { class: 'bento-grid' }, helloTile(hello), myTile(), getTile()),
    groups.map((group) => groupBlock(group, group.people.length
      ? h('div', { class: 'bento-grid bento-people' }, group.people.map(personTile))
      : h('p', { class: 'muted' }, state.me.is_admin
        ? t('Noch niemand da. Lade die anderen unter „Verwaltung“ ein.') : t('Hier ist noch niemand.')), 'bento-group')),
    chatTile());
}
