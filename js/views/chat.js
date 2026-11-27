// Chat of the givers for one list. The list owner can neither read nor write here (database rule).
// Tap a message to answer it; the gift button attaches a wish of this list.
import { h, icon, busy, toast, confirmSheet, sheet } from '../ui.js';
import { state, person, nameOf, messagesOf, markChatSeen, wishById, actions } from '../store.js';
import { listHeader, notFound } from './list.js';
import { bubble, wishRef, pickWish, snippet } from './chatparts.js';
import { takeChatWish } from '../nav.js';
import { notifyOthers } from '../push.js';

// Returns { node, update } so new messages can arrive without wiping what is being typed.
export function mountChat(ownerId) {
  const owner = person(ownerId);
  if (!owner) return { node: notFound(), update: () => {} };

  let replyTo = null; // message object
  let wishId = takeChatWish(ownerId);

  const head = h('div');
  const list = h('ol', { class: 'chat-list', 'aria-live': 'polite' });
  const context = h('div', { class: 'composer-context' });
  const input = h('textarea', { rows: 1, maxlength: 2000, placeholder: 'Nachricht schreiben …',
    'aria-label': 'Nachricht' });
  const attach = h('button', { class: 'btn ghost icon-only composer-attach', type: 'button',
    'aria-label': 'Wunsch anhängen', title: 'Über einen Wunsch reden' }, icon('gift'));
  const send = h('button', { class: 'btn primary icon-only', type: 'submit', 'aria-label': 'Senden' }, icon('send'));
  const composer = h('form', { class: 'composer' }, context, h('div', { class: 'composer-row' }, attach, input, send));

  const renderContext = () => {
    const items = [];
    if (replyTo) {
      items.push(h('div', { class: 'context-item' },
        h('span', { class: 'context-label' }, replyTo.author_id === state.me.id
          ? 'Antwort auf dich:' : `Antwort an ${nameOf(replyTo.author_id)}:`),
        h('span', { class: 'context-text' }, snippet(replyTo.body, 60)),
        h('button', { class: 'context-close', type: 'button', 'aria-label': 'Antwort entfernen',
          onClick: () => { replyTo = null; renderContext(); } }, '×')));
    }
    const wish = wishId ? wishById(wishId) : null;
    if (wish) {
      items.push(h('div', { class: 'context-item' }, wishRef(wish, { link: false }),
        h('button', { class: 'context-close', type: 'button', 'aria-label': 'Wunsch entfernen',
          onClick: () => { wishId = null; renderContext(); } }, '×')));
    }
    context.replaceChildren(...items);
    input.placeholder = wish ? 'Was möchtest du dazu sagen?' : 'Nachricht schreiben …';
  };

  attach.addEventListener('click', async () => {
    const chosen = await pickWish(ownerId);
    if (!chosen) return;
    wishId = chosen;
    renderContext();
    input.focus();
  });

  const startReply = (message) => {
    replyTo = message;
    renderContext();
    input.focus();
  };

  const actionsFor = (message) => sheet('Nachricht', (close) => {
    const mine = message.author_id === state.me.id;
    return h('div', { class: 'stack' },
      h('p', { class: 'muted' }, snippet(message.body, 140)),
      h('button', { class: 'btn primary', type: 'button', onClick: () => { close(); startReply(message); } },
        'Antworten'),
      h('button', { class: 'btn ghost', type: 'button', onClick: async () => {
        close();
        try {
          await navigator.clipboard.writeText(message.body);
          toast('Text kopiert');
        } catch {
          toast('Kopieren ging nicht.', 'error');
        }
      } }, 'Text kopieren'),
      mine ? h('button', { class: 'btn danger-ghost', type: 'button', onClick: async () => {
        close();
        const ok = await confirmSheet('Nachricht löschen?', snippet(message.body, 140), 'Löschen', true);
        if (ok) busy(null, async () => {
          await actions.deleteMessage(message.id);
          toast('Nachricht gelöscht');
        });
      } }, 'Löschen') : null);
  });

  const grow = () => {
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 140)}px`;
  };
  input.addEventListener('input', grow);
  composer.addEventListener('submit', (event) => {
    event.preventDefault();
    const body = input.value.trim();
    if (!body) {
      input.focus();
      return;
    }
    busy(send, async () => {
      const extra = {};
      if (replyTo) extra.reply_to = replyTo.id;
      if (wishId) extra.wish_id = wishId;
      const id = await actions.sendMessage(ownerId, body, extra);
      notifyOthers(id);
      input.value = '';
      replyTo = null;
      wishId = null;
      renderContext();
      grow();
      requestAnimationFrame(() => scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }));
    });
  });

  // Keep the last message above the composer, whatever its height.
  new ResizeObserver(() => {
    list.style.paddingBottom = `${composer.offsetHeight + 16}px`;
  }).observe(composer);

  let lastCount = -1;
  const update = () => {
    const current = person(ownerId);
    if (!current) return;
    markChatSeen(ownerId);
    head.replaceChildren(listHeader(current, 'chat'),
      h('p', { class: 'secret-note' }, icon('lock'),
        `${current.display_name} sieht diesen Chat nicht. Tipp: Nachricht antippen, um darauf zu antworten.`));
    const messages = messagesOf(ownerId);
    if (replyTo && !messages.some((m) => m.id === replyTo.id)) replyTo = null;
    const nearBottom = innerHeight + scrollY >= document.body.scrollHeight - 160;
    list.replaceChildren(...(messages.length ? messages.map((m) => bubble(m, actionsFor)) : [
      h('li', { class: 'empty' }, h('p', { class: 'empty-title' }, 'Noch keine Nachrichten'),
        h('p', null, 'Schreib als Erste:r, was du vorhast, oder häng mit dem Geschenk-Knopf einen Wunsch an.')),
    ]));
    renderContext();
    if (messages.length !== lastCount && (nearBottom || lastCount === -1)) {
      requestAnimationFrame(() => scrollTo({ top: document.body.scrollHeight }));
    }
    lastCount = messages.length;
  };

  update();
  if (wishId) requestAnimationFrame(() => input.focus());
  return { node: h('div', { class: 'page chat' }, head, list, composer), update };
}
