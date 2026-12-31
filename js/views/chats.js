// All chats in one place, newest first, plus the switch for push notices on this device.
import { t, tn, mark } from '../i18n.js';
import { h, icon, avatar, relTime, busy, toast } from '../ui.js';
import { chatSummaries, nameOf, canDirect, directUnread } from '../store.js';
import { pushStatus, enablePush, disablePush } from '../push.js';
import { snippet, messageText } from './chatparts.js';
import { groupOf } from '../chatgroups.js';
import { directList } from './direct.js';

let lastStatus = null; // shown right away on re-render, refreshed in the background

// two: the part "Zu zweit" (031, #/chats/zwei), else the chats about the lists.
export function renderChats(two = false) {
  const chats = chatSummaries();
  const part = (on, href, name, unread) => h('a', { class: `tab ${on ? 'active' : ''}`, href, 'aria-current': on ? 'page' : null }, name,
    unread ? h('span', { class: 'badge', 'aria-label': tn(unread, '{n} neue Nachricht', '{n} neue Nachrichten') }, String(unread)) : null);
  const direct = canDirect();
  const head = h('header', { class: 'page-head' },
    h('a', { class: 'back', href: '#/' }, icon('back'), t('Übersicht')),
    h('h1', null, direct ? t('Chats') : t('Alle Chats')),
    direct ? h('nav', { class: 'tabs', 'aria-label': t('Welche Chats') },
      part(!two, '#/chats', t('Über die Listen'), chats.reduce((sum, c) => sum + c.unread, 0)),
      part(two, '#/chats/zwei', t('Zu zweit'), directUnread())) : null);
  if (two && direct) return h('div', { class: 'page' }, head, directList());
  return h('div', { class: 'page' }, head,
    h('p', { class: 'secret-note' }, icon('lock'),
      t('Zu jeder Liste gibt es einen eigenen Chat. Die Person, der die Liste gehört, sieht ihn nie.')),
    pushCard(),
    chats.length
      ? h('ul', { class: 'cards tray' }, chats.map(chatRow))
      : h('div', { class: 'empty' }, h('p', { class: 'empty-title' }, t('Noch niemand da')),
        h('p', null, t('Sobald andere dabei sind, findest du hier ihre Chats.'))));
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

const TEXTS = {
  on: mark('Ist an. Du bekommst eine Mitteilung, wenn jemand in einem Chat schreibt. Was geschrieben wurde, steht nicht darin.'),
  off: mark('Bekomm eine Mitteilung aufs Handy, wenn jemand in einem Chat schreibt. Der Text der Nachricht steht nicht darin, falls jemand anderes auf dein Handy schaut.'),
  denied: mark('Mitteilungen sind für diese Seite blockiert. Erlauben kannst du sie in den Einstellungen des Browsers (Website-Einstellungen, dann Benachrichtigungen).'),
  'install-first': mark('Auf dem iPhone geht das nur aus der App auf dem Home-Bildschirm: unten das Teilen-Symbol, dann „Zum Home-Bildschirm“. Danach die Wunschliste von dort öffnen und hier einschalten.'),
  unsupported: mark('Dieser Browser kann keine Mitteilungen anzeigen. Am Handy klappt es mit Chrome (Android) oder Safari (iPhone).'),
};

function pushCard() {
  const text = h('p', { class: 'muted' });
  const actions = h('div', { class: 'row' });
  const card = h('section', { class: 'card stack push-card' }, h('h2', null, t('Benachrichtigungen')), text, actions);

  const show = (status) => {
    lastStatus = status;
    text.textContent = TEXTS[status] ? t(TEXTS[status]) : '';
    actions.replaceChildren();
    if (status === 'off') {
      const on = h('button', { class: 'btn primary', type: 'button' }, t('Einschalten'));
      on.addEventListener('click', () => busy(on, async () => {
        const result = await enablePush();
        if (result === 'granted') toast(t('Benachrichtigungen sind an'));
        else toast(t('Ohne Erlaubnis geht es leider nicht.'), 'error');
        show(await pushStatus());
      }));
      actions.append(on);
    } else if (status === 'on') {
      const off = h('button', { class: 'btn ghost small', type: 'button' }, t('Ausschalten'));
      off.addEventListener('click', () => busy(off, async () => {
        await disablePush();
        toast(t('Benachrichtigungen sind aus'));
        show(await pushStatus());
      }));
      actions.append(off);
    }
  };

  if (lastStatus) show(lastStatus);
  else text.textContent = t('Prüfe …');
  pushStatus().then(show).catch(() => show('unsupported'));
  return card;
}
