// Overview: two tiles (my list, chats), then everyone I share a circle with, each with a progress bar.
import { h, icon, avatar, plural, toneOf } from '../ui.js';
import { wrapping } from '../gift.js';
import { christmasButton } from '../chrome.js';
import { desk } from '../desk.js';
import { renderHomeDesk } from './homedesk.js';
import { state, others, openWishesOf, reservationOf, unreadCount, circlesOf, totalUnread } from '../store.js';
import { arrange, tally, wishCount } from '../orview.js';
import { hasMoney, moneyMeta } from './money.js';
import { yearCard } from './yearcheck.js';

export function renderHome() {
  const mine = wishCount(openWishesOf(state.me.id)); // an or-group counts once, as in the lists
  const people = others();
  const myCircles = circlesOf(state.me.id);

  let groups;
  if (myCircles.length > 1) {
    groups = myCircles.map((circle) => {
      const ids = state.members.filter((m) => m.circle_id === circle.id).map((m) => m.person_id);
      return { title: circle.name, people: people.filter((p) => ids.includes(p.id)) };
    });
  } else {
    groups = [{ title: 'Wunschlisten der anderen', people }];
  }

  if (desk.matches) return renderHomeDesk(groups, { greeting: greeting(), days: daysLeft(), bauble: christmasButton() });

  return h('div', { class: 'page' },
    h('section', { class: 'hello' },
      h('p', { class: 'hello-small' }, greeting()),
      h('h1', null, `Hallo ${state.me.display_name}!`),
      h('span', { class: 'ornament', 'aria-hidden': 'true' }, h('span', { class: 'ornament-mid' })),
      christmasButton()),
    yearCard(),
    h('div', { class: 'tiles' },
      h('a', { class: 'card tile', href: '#/me' },
        h('span', { class: 'tile-icon' }, icon('star')),
        h('span', null,
          h('span', { class: 'card-title' }, 'Meine Wünsche'),
          h('span', { class: 'tile-meta' }, mine ? plural(mine, 'Wunsch', 'Wünsche') : 'Noch leer'))),
      chatsTile(),
      moneyTile()),
    groups.map((group) => h('section', { class: 'group' },
      h('h2', null, group.title),
      group.people.length
        ? h('ul', { class: 'cards tray' }, group.people.map(personCard))
        : h('p', { class: 'muted' }, state.me.is_admin
          ? 'Noch niemand da. Lade die anderen unter „Verwaltung“ ein.'
          : 'Hier ist noch niemand.'))));
}

function chatsTile() {
  const unread = totalUnread();
  return h('a', { class: 'card tile', href: '#/chats' },
    h('span', { class: 'tile-icon' }, icon('chat')),
    h('span', null,
      h('span', { class: 'card-title' }, 'Alle Chats'),
      h('span', { class: 'tile-meta' }, unread ? plural(unread, 'neue Nachricht', 'neue Nachrichten') : 'Alles gelesen')),
    unread ? h('span', { class: 'badge', 'aria-label': plural(unread, 'neue Nachricht', 'neue Nachrichten') }, String(unread)) : null);
}

// Only for whoever shares costs of a present (017): what is still open, and the way to "Was zahle ich an wen".
function moneyTile() {
  if (!hasMoney()) return null;
  return h('a', { class: 'card tile tile-wide', href: '#/geld' },
    h('span', { class: 'tile-icon' }, icon('euro')),
    h('span', null,
      h('span', { class: 'card-title' }, 'Was zahle ich an wen'),
      h('span', { class: 'tile-meta' }, moneyMeta())));
}

function personCard(p) {
  const open = openWishesOf(p.id);
  const { taken, total } = tally(arrange(open), (w) => Boolean(reservationOf(w.id))); // the same count as on the list
  const mineCount = open.filter((w) => reservationOf(w.id)?.reserved_by === state.me.id).length;
  const unread = unreadCount(p.id);
  const lines = [];
  if (!open.length) lines.push('noch keine Wünsche');
  else lines.push(`${plural(total, 'Wunsch', 'Wünsche')}, ${taken} vergeben`);
  const pct = total ? Math.round((taken / total) * 100) : 0;
  return h('li', null,
    h('a', { class: `card person-card package ${toneOf(p.display_name)}`, href: `#/p/${p.id}` },
      avatar(p.display_name, '', p.photo_path),
      h('span', { class: 'grow' },
        h('span', { class: 'card-title' }, p.display_name),
        h('span', { class: 'person-meta' }, lines.join(' · ')),
        open.length ? h('span', { class: 'progress', 'aria-hidden': 'true' }, h('span', { style: `--p:${pct}%` })) : null,
        mineCount ? h('span', { class: 'pill mine small' }, icon('gift'), `du besorgst ${mineCount}`) : null),
      unread ? h('span', { class: 'badge', title: 'neue Nachrichten' }, icon('chat'), String(unread)) : null,
      h('span', { class: 'chev' }, '›'),
      wrapping()));
}

function greeting() {
  const now = new Date();
  const christmas = new Date(now.getFullYear(), 11, 24);
  const days = Math.ceil((christmas - now) / 86400000);
  if (days > 1 && days <= 40) return `Noch ${days} Tage bis Heiligabend`;
  if (now.getMonth() === 11 && days === 1) return 'Morgen ist Heiligabend';
  if (now.getMonth() === 11 && days === 0) return 'Frohe Weihnachten!';
  return 'Schön, dass du da bist';
}

// Only while the greeting counts down, too.
function daysLeft() {
  const now = new Date();
  const days = Math.ceil((new Date(now.getFullYear(), 11, 24) - now) / 86400000);
  return days > 1 && days <= 40 ? days : 0;
}
