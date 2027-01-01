// All chats in one place, newest first, and at the top the bell for push notices on this device (pushbell.js).
import { t, tn } from '../i18n.js';
import { h, icon, avatar, relTime } from '../ui.js';
import { chatSummaries, nameOf, canDirect, directUnread } from '../store.js';
import { pushBell } from './pushbell.js';
import { snippet, messageText } from './chatparts.js';
import { groupOf } from '../chatgroups.js';
import { directList } from './direct.js';

// two: the part "Zu zweit" (031, #/chats/zwei), else the chats about the lists.
export function renderChats(two = false) {
  const chats = chatSummaries();
  const part = (on, href, name, unread) => h('a', { class: `tab ${on ? 'active' : ''}`, href, 'aria-current': on ? 'page' : null }, name,
    unread ? h('span', { class: 'badge', 'aria-label': tn(unread, '{n} neue Nachricht', '{n} neue Nachrichten') }, String(unread)) : null);
  const direct = canDirect();
  const head = h('header', { class: 'page-head' },
    h('a', { class: 'back', href: '#/' }, icon('back'), t('Übersicht')),
    h('div', { class: 'title-row chats-title' }, h('h1', null, direct ? t('Chats') : t('Alle Chats')), pushBell()),
    direct ? h('nav', { class: 'tabs', 'aria-label': t('Welche Chats') },
      part(!two, '#/chats', t('Über die Listen'), chats.reduce((sum, c) => sum + c.unread, 0)),
      part(two, '#/chats/zwei', t('Zu zweit'), directUnread())) : null);
  if (two && direct) return h('div', { class: 'page' }, head, directList());
  return h('div', { class: 'page' }, head,
    chats.length
      ? h('ul', { class: 'cards tray' }, chats.map(chatRow))
      : h('div', { class: 'empty' }, h('p', { class: 'empty-title' }, t('Noch niemand da')),
        h('p', null, t('Sobald andere dabei sind, findest du hier ihre Chats.'))),
    h('p', { class: 'secret-note chats-note' }, icon('lock'),
      t('Zu jeder Liste gibt es einen eigenen Chat. Die Person, der die Liste gehört, sieht ihn nie.')));
}

function chatRow({ person, last, unread }) {
  const group = groupOf(last); // with a chat per group: where the last message is
  const line = last ? `${group ? `${group} · ` : ''}${nameOf(last.author_id)}: ${snippet(messageText(last), 60)}` : t('Noch keine Nachrichten');
  return h('li', null,
    h('a', { class: `card person-card chat-row ${unread ? 'has-unread' : ''}`, href: `#/p/${person.id}/chat` },
      avatar(person.display_name, '', person.photo_path),
      h('span', { class: 'grow' },
        h('span', { class: 'chat-row-head' },
          h('span', { class: 'card-title' }, t('Chat zu {name}', { name: person.display_name })),
          last ? h('span', { class: 'chat-row-time' }, relTime(last.created_at)) : null),
        h('span', { class: 'muted chat-row-line' }, line)),
      unread ? h('span', { class: 'badge', title: t('neue Nachrichten') }, String(unread)) : null,
      h('span', { class: 'chev' }, '›')));
}
