// A chat between two people (031, Vitus 31.12.: variant A, a part of its own under "Chats"): only the two read it, no
// admin, no caretaker. The other one reads everything here, also about their presents, so the page says so.
// Without a shared group it stays readable, but nobody can write any more. With myself (admins, 032): to try things out.
import { t } from '../i18n.js';
import { h, icon, avatar, relTime, sheet } from '../ui.js';
import { state, person, actions, markChatSeen, directWith, directThreads, directName, directPeople, canWriteTo, dmKey, unreadDirect, isChild, others } from '../store.js';
import { bubble, startsGroup, snippet, messageText } from './chatparts.js';
import { mountComposer, messageList } from './composer.js';
import { notifyDirect } from '../push.js';

export function mountDirect(otherId) {
  const self = otherId === state.me.id;
  const head = h('div');
  const list = h('ol', { class: 'chat-list', 'aria-live': 'polite' });
  const closed = h('p', { class: 'chat-closed' },
    t('Ihr seid in keiner gemeinsamen Gruppe mehr. Lesen und eigene Nachrichten löschen geht weiter, schreiben nicht.'));
  const composer = mountComposer({
    placeholder: () => (self ? t('Test-Nachricht an dich …') : t('Nachricht an {name} …', { name: directName(otherId) })),
    sendText: (body, extra) => actions.sendDirect(otherId, body, extra),
    sendVoice: (recording, extra) => actions.sendDirectVoice(otherId, recording, extra),
    remove: (message) => actions.deleteDirect(message.id),
    sent: notifyDirect,
  });
  const draw = messageList(list, composer.node);

  const update = () => {
    const name = directName(otherId);
    const who = person(otherId);
    const open = canWriteTo(otherId);
    const messages = directWith(otherId);
    markChatSeen(dmKey(otherId));
    composer.keepOnly(messages);
    head.replaceChildren(
      h('header', { class: 'page-head' },
        h('a', { class: 'back', href: '#/chats/zwei' }, icon('back'), t('Chats')),
        h('div', { class: 'title-row' }, avatar(self ? state.me.display_name : name, 'big', who?.photo_path), h('h1', null, name))),
      h('p', { class: 'secret-note' }, icon('lock'), self
        ? t('Nur du siehst das. Hier kannst du Nachrichten, Sprachnachrichten und Mitteilungen ausprobieren, ohne jemanden zu stören.')
        : open ? t('Nur ihr zwei lest mit, auch niemand aus der Verwaltung. {name} liest alles: verrate hier keine Geschenke für {name}.', { name })
          : t('Nur ihr zwei lest mit, auch niemand aus der Verwaltung.')));
    draw(messages.length
      ? messages.map((m, i) => bubble(m, (x) => composer.actionsFor(x, open), startsGroup(m, messages[i - 1]), { kind: 'direct', rows: messages }))
      : [h('li', { class: 'empty' }, h('p', { class: 'empty-title' }, t('Noch keine Nachrichten')),
        h('p', null, self ? t('Schreib dir selbst etwas oder sprich etwas ein.') : t('Schreib {name} etwas. Das lest nur ihr zwei.', { name })))]);
    composer.node.hidden = !open;
    closed.hidden = open;
    composer.refresh();
  };
  update();
  return { node: h('div', { class: 'page chat' }, head, list, closed, composer.node), update };
}

// The part "Zu zweit" under "Chats" (js/views/chats.js): write to somebody, and the conversations, newest first.
export function directList() {
  const threads = directThreads();
  const test = state.me.is_admin && !threads.some((x) => x.id === state.me.id) ? [{ id: state.me.id, last: null }] : [];
  return [
    h('p', { class: 'secret-note' }, icon('lock'),
      t('Nur ihr zwei lest mit, auch niemand aus der Verwaltung. Die andere Person liest alles: nichts über ihre Geschenke schreiben.')),
    h('button', { class: 'btn primary wide direct-new', type: 'button', onClick: pickPerson }, icon('plus'), t('Neue Nachricht')),
    threads.length + test.length ? h('ul', { class: 'cards tray' }, [...threads, ...test].map(threadRow))
      : h('div', { class: 'empty' }, h('p', { class: 'empty-title' }, t('Noch keine Gespräche')),
        h('p', null, t('Schreib jemandem aus deinen Gruppen direkt, zum Beispiel für eine Absprache zu zweit.'))),
  ];
}

function threadRow({ id, last }) {
  const self = id === state.me.id;
  const name = directName(id);
  const unread = unreadDirect(id);
  const line = !last ? t('Zum Ausprobieren, sieht nur du')
    : `${last.author_id === state.me.id && !self ? `${t('Du')}: ` : ''}${snippet(messageText(last), 60)}`;
  return h('li', null,
    h('a', { class: `card person-card chat-row ${unread ? 'has-unread' : ''}`, href: `#/dm/${id}` },
      avatar(self ? state.me.display_name : name, '', person(id)?.photo_path),
      h('span', { class: 'grow' },
        h('span', { class: 'chat-row-head' }, h('span', { class: 'card-title' }, name),
          last ? h('span', { class: 'chat-row-time' }, relTime(last.created_at)) : null),
        h('span', { class: 'muted chat-row-line' }, canWriteTo(id) ? line : `${t('nur noch lesen')} · ${line}`)),
      unread ? h('span', { class: 'badge', title: t('neue Nachrichten') }, String(unread)) : null,
      h('span', { class: 'chev' }, '›')));
}

async function pickPerson() {
  const without = others().filter((p) => isChild(p.id)).map((p) => p.display_name);
  const people = directPeople();
  const id = await sheet(t('An wen?'), (close) => h('div', { class: 'stack' },
    people.length ? h('ul', { class: 'pick-list' }, people.map((p) => h('li', null,
      h('button', { class: 'pick-item direct-pick', type: 'button', onClick: () => close(p.id) }, avatar(p.display_name, 'small', p.photo_path), p.display_name))))
      : h('p', { class: 'muted' }, t('In deinen Gruppen ist noch niemand.')),
    without.length ? h('p', { class: 'muted small' }, t('Ohne eigenes Handy geht es nicht: {names}', { names: without.join(', ') })) : null));
  if (id) location.hash = `#/dm/${id}`;
}
