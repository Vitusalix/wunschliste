// All chats in one place, newest first, plus the switch for push notices on this device.
import { h, icon, avatar, relTime, busy, toast } from '../ui.js';
import { chatSummaries, nameOf } from '../store.js';
import { pushStatus, enablePush, disablePush } from '../push.js';
import { snippet } from './chatparts.js';

let lastStatus = null; // shown right away on re-render, refreshed in the background

export function renderChats() {
  const chats = chatSummaries();
  return h('div', { class: 'page' },
    h('header', { class: 'page-head' },
      h('a', { class: 'back', href: '#/' }, icon('back'), 'Übersicht'),
      h('h1', null, 'Alle Chats')),
    h('p', { class: 'secret-note' }, icon('lock'),
      'Zu jeder Liste gibt es einen eigenen Chat. Die Person, der die Liste gehört, sieht ihn nie.'),
    pushCard(),
    chats.length
      ? h('ul', { class: 'cards tray' }, chats.map(chatRow))
      : h('div', { class: 'empty' }, h('p', { class: 'empty-title' }, 'Noch niemand da'),
        h('p', null, 'Sobald andere dabei sind, findest du hier ihre Chats.')));
}

function chatRow({ person, last, unread }) {
  const line = last ? `${nameOf(last.author_id)}: ${snippet(last.body, 60)}` : 'Noch keine Nachrichten';
  return h('li', null,
    h('a', { class: `card person-card chat-row ${unread ? 'has-unread' : ''}`, href: `#/p/${person.id}/chat` },
      avatar(person.display_name, '', person.photo_path),
      h('span', { class: 'grow' },
        h('span', { class: 'chat-row-head' },
          h('span', { class: 'card-title' }, `Chat zu ${person.display_name}`),
          last ? h('span', { class: 'chat-row-time' }, relTime(last.created_at)) : null),
        h('span', { class: 'muted chat-row-line' }, line)),
      unread ? h('span', { class: 'badge', title: 'neue Nachrichten' }, String(unread)) : null,
      h('span', { class: 'chev' }, '›')));
}

const TEXTS = {
  on: 'Ist an. Du bekommst eine Mitteilung, wenn jemand in einem Chat schreibt. Was geschrieben wurde, steht nicht darin.',
  off: 'Bekomm eine Mitteilung aufs Handy, wenn jemand in einem Chat schreibt. Der Text der Nachricht steht nicht darin, '
    + 'falls jemand anderes auf dein Handy schaut.',
  denied: 'Mitteilungen sind für diese Seite blockiert. Erlauben kannst du sie in den Einstellungen des Browsers '
    + '(Website-Einstellungen, dann Benachrichtigungen).',
  'install-first': 'Auf dem iPhone geht das nur aus der App auf dem Home-Bildschirm: unten das Teilen-Symbol, dann '
    + '„Zum Home-Bildschirm“. Danach die Wunschliste von dort öffnen und hier einschalten.',
  unsupported: 'Dieser Browser kann keine Mitteilungen anzeigen. Am Handy klappt es mit Chrome (Android) oder Safari (iPhone).',
};

function pushCard() {
  const text = h('p', { class: 'muted' });
  const actions = h('div', { class: 'row' });
  const card = h('section', { class: 'card stack push-card' }, h('h2', null, 'Benachrichtigungen'), text, actions);

  const show = (status) => {
    lastStatus = status;
    text.textContent = TEXTS[status] || '';
    actions.replaceChildren();
    if (status === 'off') {
      const on = h('button', { class: 'btn primary', type: 'button' }, 'Einschalten');
      on.addEventListener('click', () => busy(on, async () => {
        const result = await enablePush();
        if (result === 'granted') toast('Benachrichtigungen sind an');
        else toast('Ohne Erlaubnis geht es leider nicht.', 'error');
        show(await pushStatus());
      }));
      actions.append(on);
    } else if (status === 'on') {
      const off = h('button', { class: 'btn ghost small', type: 'button' }, 'Ausschalten');
      off.addEventListener('click', () => busy(off, async () => {
        await disablePush();
        toast('Benachrichtigungen sind aus');
        show(await pushStatus());
      }));
      actions.append(off);
    }
  };

  if (lastStatus) show(lastStatus);
  else text.textContent = 'Prüfe …';
  pushStatus().then(show).catch(() => show('unsupported'));
  return card;
}
