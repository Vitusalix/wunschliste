// Chat of the givers for one list. The list owner can neither read nor write here (database rule).
// Tap a message to answer it; the gift button attaches a wish of this list. Who shares several groups with the list owner
// has one chat per group and switches between them at the top (js/chatgroups.js).
import { t } from '../i18n.js';
import { h, icon, busy, toast, confirmSheet, sheet } from '../ui.js';
import { state, person, nameOf, messagesOf, markChatSeen, wishById, actions, canVoice } from '../store.js';
import { listHeader, notFound } from './list.js';
import { bubble, startsGroup, wishRef, pickWish, snippet, messageText } from './chatparts.js';
import { voiceBar } from './voicebar.js';
import { canRecord, isVoiceOnly } from '../voice.js';
import { takeChatWish } from '../nav.js';
import { notifyOthers } from '../push.js';
import { chatGroups, inGroup, pickedGroup, rememberGroup, writeGroup, unreadIn } from '../chatgroups.js';

// Returns { node, update } so new messages can arrive without wiping what is being typed.
export function mountChat(ownerId) {
  const owner = person(ownerId);
  if (!owner) return { node: notFound(), update: () => {} };

  let replyTo = null; // message object
  let wishId = takeChatWish(ownerId);
  let circle = pickedGroup(ownerId); // null: one chat for everybody
  const fresh = Object.fromEntries(chatGroups(ownerId).map((c) => [c.id, unreadIn(ownerId, c.id)])); // before it counts as read

  const head = h('div');
  const groupBar = h('div', { class: 'chat-groups' });
  const list = h('ol', { class: 'chat-list', 'aria-live': 'polite' });
  const context = h('div', { class: 'composer-context' });
  const input = h('textarea', { rows: 1, maxlength: 2000, placeholder: t('Nachricht schreiben …'),
    'aria-label': t('Nachricht') });
  const attach = h('button', { class: 'btn ghost icon-only composer-attach', type: 'button',
    'aria-label': t('Wunsch anhängen'), title: t('Über einen Wunsch reden') }, icon('gift'));
  const send = h('button', { class: 'btn primary icon-only', type: 'submit', 'aria-label': t('Senden') }, icon('send'));
  const row = h('div', { class: 'composer-row' }, attach, input, send);
  const composer = h('form', { class: 'composer' }, context, row);
  // Voice messages (030): the microphone stands where "send" is while nothing is typed (js/views/voicebar.js).
  const voice = canVoice() && canRecord() && writeGroup(ownerId, circle) ? voiceBar(composer, { send: sendVoice }) : null;
  if (voice) {
    composer.classList.add('can-voice');
    row.append(...voice.panel, voice.mic);
    composer.insertBefore(voice.note, row);
  }
  const typed = () => composer.classList.toggle('has-text', Boolean(input.value.trim()));

  const renderContext = () => {
    const items = [];
    if (replyTo) {
      items.push(h('div', { class: 'context-item' },
        h('span', { class: 'context-label' }, replyTo.author_id === state.me.id
          ? t('Antwort auf dich:') : t('Antwort an {name}:', { name: nameOf(replyTo.author_id) })),
        h('span', { class: 'context-text' }, snippet(messageText(replyTo), 60)),
        h('button', { class: 'context-close', type: 'button', 'aria-label': t('Antwort entfernen'),
          onClick: () => { replyTo = null; renderContext(); } }, '×')));
    }
    const wish = wishId ? wishById(wishId) : null;
    if (wish) {
      items.push(h('div', { class: 'context-item' }, wishRef(wish, { link: false }),
        h('button', { class: 'context-close', type: 'button', 'aria-label': t('Wunsch entfernen'),
          onClick: () => { wishId = null; renderContext(); } }, '×')));
    }
    context.replaceChildren(...items);
    input.placeholder = wish ? t('Was möchtest du dazu sagen?') : t('Nachricht schreiben …');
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

  const actionsFor = (message) => sheet(t('Nachricht'), (close) => {
    const mine = message.author_id === state.me.id;
    return h('div', { class: 'stack' },
      h('p', { class: 'muted' }, snippet(messageText(message), 140)),
      h('button', { class: 'btn primary', type: 'button', onClick: () => { close(); startReply(message); } },
        t('Antworten')),
      isVoiceOnly(message) ? null : h('button', { class: 'btn ghost', type: 'button', onClick: async () => {
        close();
        try {
          await navigator.clipboard.writeText(message.body);
          toast(t('Text kopiert'));
        } catch {
          toast(t('Kopieren ging nicht.'), 'error');
        }
      } }, t('Text kopieren')),
      mine ? h('button', { class: 'btn danger-ghost', type: 'button', onClick: async () => {
        close();
        const ok = await confirmSheet(t('Nachricht löschen?'), snippet(messageText(message), 140), t('Löschen'), true);
        if (ok) busy(null, async () => {
          await actions.deleteMessage(message.id);
          toast(t('Nachricht gelöscht'));
        });
      } }, t('Löschen')) : null);
  });

  const grow = () => {
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 140)}px`;
  };
  input.addEventListener('input', () => { grow(); typed(); });
  // What goes along with a message: the answer, the wish, the group.
  const extraNow = () => {
    const extra = {};
    if (replyTo) extra.reply_to = replyTo.id;
    if (wishId) extra.wish_id = wishId;
    const group = writeGroup(ownerId, circle);
    if (group) extra.circle_id = group;
    return extra;
  };
  const sent = (id) => {
    notifyOthers(id);
    replyTo = null;
    wishId = null;
    renderContext();
    requestAnimationFrame(() => scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }));
  };
  async function sendVoice(recording) {
    sent(await actions.sendVoice(ownerId, recording, extraNow()));
  }
  composer.addEventListener('submit', (event) => {
    event.preventDefault();
    const body = input.value.trim();
    if (!body) {
      input.focus();
      return;
    }
    busy(send, async () => {
      const id = await actions.sendMessage(ownerId, body, extraNow());
      input.value = '';
      grow();
      typed();
      sent(id);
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
        t('{name} sieht diesen Chat nicht. Tipp: Nachricht antippen, um darauf zu antworten.', { name: current.display_name })));
    renderGroups(current);
    const messages = messagesOf(ownerId).filter((m) => !circle || inGroup(m, circle));
    if (replyTo && !messages.some((m) => m.id === replyTo.id)) replyTo = null;
    const nearBottom = innerHeight + scrollY >= document.body.scrollHeight - 160;
    list.replaceChildren(...(messages.length ? messages.map((m, i) => bubble(m, actionsFor, startsGroup(m, messages[i - 1]))) : [
      h('li', { class: 'empty' }, h('p', { class: 'empty-title' }, t('Noch keine Nachrichten')),
        h('p', null, t('Schreib als Erste:r, was du vorhast, oder häng mit dem Geschenk-Knopf einen Wunsch an.'))),
    ]));
    renderContext();
    if (messages.length !== lastCount && (nearBottom || lastCount === -1)) {
      requestAnimationFrame(() => scrollTo({ top: document.body.scrollHeight }));
    }
    lastCount = messages.length;
  };

  // Several groups: which chat this is, and the way to the others (with what is new there).
  function renderGroups(current) {
    const groups = chatGroups(ownerId);
    if (!groups.some((c) => c.id === circle)) circle = pickedGroup(ownerId);
    if (!groups.length) { groupBar.replaceChildren(); return; }
    fresh[circle] = 0;
    const name = groups.find((c) => c.id === circle)?.name;
    groupBar.replaceChildren(
      h('div', { class: 'choice', role: 'radiogroup', 'aria-label': t('Chat der Gruppe') }, groups.map((c) => h('button', {
        type: 'button', role: 'radio', 'aria-checked': String(c.id === circle), onClick: () => {
          if (c.id === circle) return;
          circle = c.id;
          rememberGroup(ownerId, c.id);
          replyTo = null;
          lastCount = -1;
          update();
        },
      }, fresh[c.id] ? t('{circle} · {n} neu', { circle: c.name, n: fresh[c.id] }) : c.name))),
      h('p', { class: 'muted small' }, t('Jede Gruppe hat ihren eigenen Chat über {name}. Hier lesen nur Leute aus „{circle}“ mit.',
        { name: current.display_name, circle: name })));
  }

  update();
  if (wishId) requestAnimationFrame(() => input.focus());
  return { node: h('div', { class: 'page chat' }, head, groupBar, list, composer), update };
}
