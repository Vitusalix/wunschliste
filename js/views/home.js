// Overview: what is open right now (strip.js), then everyone I share a circle with, each with a progress bar, by group (homegroups.js).
import { h, icon, avatar, toneOf } from '../ui.js';
import { t, tn } from '../i18n.js';
import { wrapping } from '../gift.js';
import { christmasButton } from '../chrome.js';
import { desk } from '../desk.js';
import { renderHomeDesk } from './homedesk.js';
import { state, openWishesOf, reservationOf, unreadCount, caresFor } from '../store.js';
import { homeGroups, groupBlock } from './homegroups.js';
import { arrange, tally } from '../orview.js';
import { homeCards, greetsNew } from './homecards.js';
import { openStrip } from './strip.js';

export function renderHome() {
  const groups = homeGroups();

  if (desk.matches) return renderHomeDesk(groups, { greeting: greeting(), days: daysLeft(), bauble: christmasButton() });

  return h('div', { class: 'page' },
    h('section', { class: 'hello' },
      h('p', { class: 'hello-small' }, greeting()),
      h('h1', null, greetsNew() ? t('Willkommen, {name}!', { name: state.me.display_name }) : t('Hallo {name}!', { name: state.me.display_name })),
      h('span', { class: 'ornament', 'aria-hidden': 'true' }, h('span', { class: 'ornament-mid' })),
      christmasButton()),
    homeCards(),
    openStrip(),
    groups.map((group) => h('section', { class: 'group' }, groupBlock(group, group.people.length
      ? h('ul', { class: 'cards tray' }, group.people.map(personCard))
      : h('p', { class: 'muted' }, state.me.is_admin
        ? t('Noch niemand da. Lade die anderen unter „Verwaltung“ ein.')
        : t('Hier ist noch niemand.'))))));
}

function personCard(p) {
  const open = openWishesOf(p.id);
  const { taken, total } = tally(arrange(open), (w) => Boolean(reservationOf(w.id))); // the same count as on the list
  const mineCount = open.filter((w) => reservationOf(w.id)?.reserved_by === state.me.id).length;
  const unread = unreadCount(p.id);
  const lines = [];
  if (!open.length) lines.push(t('noch keine Wünsche'));
  else lines.push(tn(total, '{n} Wunsch, {taken} vergeben', '{n} Wünsche, {taken} vergeben', { taken }));
  const pct = total ? Math.round((taken / total) * 100) : 0;
  return h('li', null,
    h('a', { class: `card person-card package ${toneOf(p.display_name)}`, href: caresFor(p.id) ? `#/p/${p.id}/pflegen` : `#/p/${p.id}` },
      avatar(p.display_name, '', p.photo_path),
      h('span', { class: 'grow' },
        h('span', { class: 'person-head' }, h('span', { class: 'card-title' }, p.display_name),
          unread ? h('span', { class: 'badge', title: t('neue Nachrichten') }, icon('chat'), String(unread)) : null),
        h('span', { class: 'person-meta' }, lines.join(' · ')),
        open.length ? h('span', { class: 'progress', 'aria-hidden': 'true' }, h('span', { style: `--p:${pct}%` })) : null,
        mineCount ? h('span', { class: 'person-note mine' }, icon('gift'), t('du besorgst {n}', { n: mineCount })) : null,
        caresFor(p.id) ? h('span', { class: 'person-note' }, icon('pen'), t('du pflegst die Liste')) : null), // 025
      h('span', { class: 'chev' }, '›'),
      wrapping()));
}

function greeting() {
  const now = new Date();
  const christmas = new Date(now.getFullYear(), 11, 24);
  const days = Math.ceil((christmas - now) / 86400000);
  if (days > 1 && days <= 40) return t('Noch {days} Tage bis Heiligabend', { days });
  if (now.getMonth() === 11 && days === 1) return t('Morgen ist Heiligabend');
  if (now.getMonth() === 11 && days === 0) return t('Frohe Weihnachten!');
  return t('Schön, dass du da bist');
}

// Only while the greeting counts down, too.
function daysLeft() {
  const now = new Date();
  const days = Math.ceil((new Date(now.getFullYear(), 11, 24) - now) / 86400000);
  return days > 1 && days <= 40 ? days : 0;
}
