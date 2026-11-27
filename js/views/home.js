// Overview: my own list on top, then everyone I share a circle with.
import { h, icon, avatar, plural } from '../ui.js';
import { state, others, openWishesOf, reservationOf, unreadCount, circlesOf, totalUnread } from '../store.js';

export function renderHome() {
  const mine = openWishesOf(state.me.id).length;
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

  return h('div', { class: 'page' },
    h('section', { class: 'hello' },
      h('p', { class: 'hello-small' }, greeting()),
      h('h1', null, `Hallo ${state.me.display_name}!`)),
    h('a', { class: 'card mine-card', href: '#/me' },
      h('span', { class: 'mine-icon' }, icon('star')),
      h('span', { class: 'grow' },
        h('span', { class: 'card-title' }, 'Meine Wünsche'),
        h('span', { class: 'muted' }, mine ? plural(mine, 'Wunsch', 'Wünsche') : 'Noch leer, trag etwas ein')),
      h('span', { class: 'chev' }, '›')),
    chatsCard(),
    groups.map((group) => h('section', { class: 'group' },
      h('h2', null, group.title),
      group.people.length
        ? h('ul', { class: 'cards' }, group.people.map(personCard))
        : h('p', { class: 'muted' }, state.me.is_admin
          ? 'Noch niemand da. Lade die anderen unter „Verwaltung“ ein.'
          : 'Hier ist noch niemand.'))));
}

function chatsCard() {
  const unread = totalUnread();
  return h('a', { class: 'card mine-card chats-card', href: '#/chats' },
    h('span', { class: 'mine-icon' }, icon('chat')),
    h('span', { class: 'grow' },
      h('span', { class: 'card-title' }, 'Alle Chats'),
      h('span', { class: 'muted' }, unread ? plural(unread, 'neue Nachricht', 'neue Nachrichten')
        : 'Absprachen zu allen Listen, Benachrichtigungen')),
    unread ? h('span', { class: 'badge' }, icon('chat'), String(unread)) : null,
    h('span', { class: 'chev' }, '›'));
}

function personCard(p) {
  const open = openWishesOf(p.id);
  const taken = open.filter((w) => reservationOf(w.id)).length;
  const mineCount = open.filter((w) => reservationOf(w.id)?.reserved_by === state.me.id).length;
  const unread = unreadCount(p.id);
  const lines = [];
  if (!open.length) lines.push('noch keine Wünsche');
  else lines.push(`${plural(open.length, 'Wunsch', 'Wünsche')}, ${taken} vergeben`);
  return h('li', null,
    h('a', { class: 'card person-card', href: `#/p/${p.id}` },
      avatar(p.display_name),
      h('span', { class: 'grow' },
        h('span', { class: 'card-title' }, p.display_name),
        h('span', { class: 'muted' }, lines.join(' · ')),
        mineCount ? h('span', { class: 'pill mine small' }, icon('gift'), `du besorgst ${mineCount}`) : null),
      unread ? h('span', { class: 'badge', title: 'neue Nachrichten' }, icon('chat'), String(unread)) : null,
      h('span', { class: 'chev' }, '›')));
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
