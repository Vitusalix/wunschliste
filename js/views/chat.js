// Chat of the givers for one list. The list owner can neither read nor write here (database rule).
import { h, icon, busy, toast, confirmSheet, relTime, avatar } from '../ui.js';
import { state, person, nameOf, messagesOf, markChatSeen, actions } from '../store.js';
import { listHeader, notFound } from './list.js';

// Returns { node, update } so new messages can arrive without wiping what is being typed.
export function mountChat(ownerId) {
  const owner = person(ownerId);
  if (!owner) return { node: notFound(), update: () => {} };

  const head = h('div');
  const list = h('ol', { class: 'chat-list', 'aria-live': 'polite' });
  const input = h('textarea', { rows: 1, maxlength: 2000, placeholder: 'Nachricht schreiben …',
    'aria-label': 'Nachricht' });
  const send = h('button', { class: 'btn primary icon-only', type: 'submit', 'aria-label': 'Senden' }, icon('send'));
  const composer = h('form', { class: 'composer' }, input, send);

  input.addEventListener('input', () => {
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 140)}px`;
  });
  composer.addEventListener('submit', (event) => {
    event.preventDefault();
    const body = input.value.trim();
    if (!body) return;
    busy(send, async () => {
      await actions.sendMessage(ownerId, body);
      input.value = '';
      input.style.height = 'auto';
    });
  });

  let lastCount = -1;
  const update = () => {
    const current = person(ownerId);
    if (!current) return;
    markChatSeen(ownerId);
    head.replaceChildren(listHeader(current, 'chat'),
      h('p', { class: 'secret-note' }, icon('lock'),
        `${current.display_name} sieht diesen Chat nicht. Hier könnt ihr euch absprechen, z. B. für ein gemeinsames Geschenk.`));
    const messages = messagesOf(ownerId);
    const nearBottom = innerHeight + scrollY >= document.body.scrollHeight - 120;
    list.replaceChildren(...(messages.length ? messages.map(bubble) : [
      h('li', { class: 'empty' }, h('p', { class: 'empty-title' }, 'Noch keine Nachrichten'),
        h('p', null, 'Schreib als Erste:r, was du vorhast.')),
    ]));
    if (messages.length !== lastCount && (nearBottom || lastCount === -1)) {
      requestAnimationFrame(() => scrollTo({ top: document.body.scrollHeight }));
    }
    lastCount = messages.length;
  };

  update();
  return { node: h('div', { class: 'page chat' }, head, list, composer), update };
}

function bubble(message) {
  const mine = message.author_id === state.me.id;
  const author = person(message.author_id);
  const node = h('li', { class: `bubble ${mine ? 'mine' : ''}` },
    mine ? null : avatar(author?.display_name || '?', 'small'),
    h('div', { class: 'bubble-body' },
      h('div', { class: 'bubble-meta' }, mine ? 'Du' : nameOf(message.author_id), ' · ', relTime(message.created_at)),
      h('div', { class: 'bubble-text' }, message.body)));
  if (mine) {
    node.addEventListener('click', async () => {
      const ok = await confirmSheet('Nachricht löschen?', message.body.slice(0, 140), 'Löschen', true);
      if (ok) busy(null, async () => {
        await actions.deleteMessage(message.id);
        toast('Nachricht gelöscht');
      });
    });
  }
  return node;
}
