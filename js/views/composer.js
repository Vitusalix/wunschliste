// What both kinds of chat share (js/views/chat.js about a list, js/views/direct.js between two): the field to write in,
// the answer above it, voice messages, and the sheet behind a message (answer, copy, delete).
import { t } from '../i18n.js';
import { h, icon, busy, toast, confirmSheet, sheet } from '../ui.js';
import { state, nameOf, canVoice } from '../store.js';
import { snippet, messageText } from './chatparts.js';
import { voiceBar } from './voicebar.js';
import { canRecord, isVoiceOnly } from '../voice.js';

// attach: a button before the field; items(): more lines above it; placeholder(): the grey text in the field.
// sendText(body, extra), sendVoice(recording, extra) save a message (extra.reply_to), remove(message) deletes it;
// sent(id) once it is there. voice: whether recordings can go into this chat.
export function mountComposer({ attach = null, items = () => [], placeholder = () => t('Nachricht schreiben …'), voice = true,
  sendText, sendVoice, remove, sent = () => {} }) {
  let replyTo = null; // message object
  const context = h('div', { class: 'composer-context' });
  const input = h('textarea', { rows: 1, maxlength: 2000, placeholder: placeholder(), 'aria-label': t('Nachricht') });
  const send = h('button', { class: 'btn primary icon-only', type: 'submit', 'aria-label': t('Senden') }, icon('send'));
  const row = h('div', { class: 'composer-row' }, attach, input, send);
  const node = h('form', { class: 'composer' }, context, row);

  const refresh = () => {
    const answer = replyTo ? h('div', { class: 'context-item' },
      h('span', { class: 'context-label' }, replyTo.author_id === state.me.id
        ? t('Antwort auf dich:') : t('Antwort an {name}:', { name: nameOf(replyTo.author_id) })),
      h('span', { class: 'context-text' }, snippet(messageText(replyTo), 60)),
      h('button', { class: 'context-close', type: 'button', 'aria-label': t('Antwort entfernen'),
        onClick: () => { replyTo = null; refresh(); } }, '×')) : null;
    context.replaceChildren(...[answer, ...items()].filter(Boolean));
    input.placeholder = placeholder();
  };
  const extra = () => (replyTo ? { reply_to: replyTo.id } : {});
  const done = (id) => {
    replyTo = null;
    sent(id);
    refresh();
    requestAnimationFrame(() => scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }));
  };

  // Voice messages (030): the microphone stands where "send" is while nothing is typed (js/views/voicebar.js).
  if (voice && canVoice() && canRecord()) {
    const bar = voiceBar(node, { send: async (recording) => done(await sendVoice(recording, extra())) });
    node.classList.add('can-voice');
    row.append(...bar.panel, bar.mic);
    node.insertBefore(bar.note, row);
  }

  const grow = () => {
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 140)}px`;
    node.classList.toggle('has-text', Boolean(input.value.trim()));
  };
  input.addEventListener('input', grow);
  node.addEventListener('submit', (event) => {
    event.preventDefault();
    const body = input.value.trim();
    if (!body) { input.focus(); return; }
    busy(send, async () => {
      const id = await sendText(body, extra());
      input.value = '';
      grow();
      done(id);
    });
  });

  // canReply: false in a chat nobody can write in any more
  const actionsFor = (message, canReply = true) => sheet(t('Nachricht'), (close) => h('div', { class: 'stack' },
    h('p', { class: 'muted' }, snippet(messageText(message), 140)),
    canReply ? h('button', { class: 'btn primary', type: 'button', onClick: () => {
      close();
      replyTo = message;
      refresh();
      input.focus();
    } }, t('Antworten')) : null,
    isVoiceOnly(message) ? null : h('button', { class: 'btn ghost', type: 'button', onClick: async () => {
      close();
      try {
        await navigator.clipboard.writeText(message.body);
        toast(t('Text kopiert'));
      } catch {
        toast(t('Kopieren ging nicht.'), 'error');
      }
    } }, t('Text kopieren')),
    message.author_id === state.me.id ? h('button', { class: 'btn danger-ghost', type: 'button', onClick: async () => {
      close();
      const ok = await confirmSheet(t('Nachricht löschen?'), snippet(messageText(message), 140), t('Löschen'), true);
      if (ok) busy(null, async () => {
        await remove(message);
        toast(t('Nachricht gelöscht'));
      });
    } }, t('Löschen')) : null));

  return {
    node, input, refresh, actionsFor,
    forget: () => { replyTo = null; },
    keepOnly: (messages) => { if (replyTo && !messages.some((m) => m.id === replyTo.id)) replyTo = null; }, // deleted meanwhile
  };
}

// Draws the messages into the list; stays at the newest one if the reader was there. Returns the function for that.
export function messageList(list, composer) {
  // Keep the last message above the composer, whatever its height.
  new ResizeObserver(() => { list.style.paddingBottom = `${composer.offsetHeight + 16}px`; }).observe(composer);
  let lastCount = -1;
  const draw = (rows) => {
    const nearBottom = innerHeight + scrollY >= document.body.scrollHeight - 160;
    list.replaceChildren(...rows);
    if (rows.length !== lastCount && (nearBottom || lastCount === -1)) {
      requestAnimationFrame(() => scrollTo({ top: document.body.scrollHeight }));
    }
    lastCount = rows.length;
  };
  draw.fresh = () => { lastCount = -1; };
  return draw;
}
