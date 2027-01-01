// Chat of the givers for one list. The list owner can neither read nor write here (database rule).
// Tap a message to answer it; the gift button attaches a wish of this list. Who shares several groups with the list owner
// has one chat per group and switches between them at the top (js/chatgroups.js).
import { t } from '../i18n.js';
import { h, icon } from '../ui.js';
import { person, messagesOf, markChatSeen, wishById, actions } from '../store.js';
import { listHeader, notFound } from './list.js';
import { bubble, startsGroup, wishRef, pickWish } from './chatparts.js';
import { mountComposer, messageList } from './composer.js';
import { takeChatWish } from '../nav.js';
import { notifyOthers } from '../push.js';
import { chatGroups, inGroup, pickedGroup, rememberGroup, writeGroup, unreadIn } from '../chatgroups.js';

// Returns { node, update } so new messages can arrive without wiping what is being typed.
export function mountChat(ownerId) {
  const owner = person(ownerId);
  if (!owner) return { node: notFound(), update: () => {} };

  let wishId = takeChatWish(ownerId);
  let circle = pickedGroup(ownerId); // null: one chat for everybody
  const fresh = Object.fromEntries(chatGroups(ownerId).map((c) => [c.id, unreadIn(ownerId, c.id)])); // before it counts as read

  const head = h('div');
  const groupBar = h('div', { class: 'chat-groups' });
  const list = h('ol', { class: 'chat-list', 'aria-live': 'polite' });
  const attach = h('button', { class: 'btn ghost icon-only composer-attach', type: 'button',
    'aria-label': t('Wunsch anhängen'), title: t('Über einen Wunsch reden') }, icon('gift'));
  // What goes along with a message: the wish, the group.
  const withMore = (extra) => {
    const group = writeGroup(ownerId, circle);
    return { ...extra, ...(wishId ? { wish_id: wishId } : {}), ...(group ? { circle_id: group } : {}) };
  };
  const wishNow = () => (wishId ? wishById(wishId) : null);
  const composer = mountComposer({
    attach,
    items: () => (wishNow() ? [h('div', { class: 'context-item' }, wishRef(wishNow(), { link: false }),
      h('button', { class: 'context-close', type: 'button', 'aria-label': t('Wunsch entfernen'),
        onClick: () => { wishId = null; composer.refresh(); } }, '×'))] : []),
    placeholder: () => (wishNow() ? t('Was möchtest du dazu sagen?') : t('Nachricht schreiben …')),
    voice: Boolean(writeGroup(ownerId, circle)),
    sendText: (body, extra) => actions.sendMessage(ownerId, body, withMore(extra)),
    sendVoice: (recording, extra) => actions.sendVoice(ownerId, recording, withMore(extra)),
    remove: (message) => actions.deleteMessage(message.id),
    sent: (id) => { notifyOthers(id); wishId = null; },
  });
  const draw = messageList(list, composer.node);

  attach.addEventListener('click', async () => {
    const chosen = await pickWish(ownerId);
    if (!chosen) return;
    wishId = chosen;
    composer.refresh();
    composer.input.focus();
  });

  const update = () => {
    const current = person(ownerId);
    if (!current) return;
    markChatSeen(ownerId);
    head.replaceChildren(listHeader(current, 'chat'),
      h('p', { class: 'secret-note' }, icon('lock'),
        t('{name} sieht diesen Chat nicht. Tipp: Nachricht antippen, um darauf zu antworten.', { name: current.display_name })));
    renderGroups(current);
    const messages = messagesOf(ownerId).filter((m) => !circle || inGroup(m, circle));
    composer.keepOnly(messages);
    draw(messages.length ? messages.map((m, i) => bubble(m, composer.actionsFor, startsGroup(m, messages[i - 1]))) : [
      h('li', { class: 'empty' }, h('p', { class: 'empty-title' }, t('Noch keine Nachrichten')),
        h('p', null, t('Schreib als Erste:r, was du vorhast, oder häng mit dem Geschenk-Knopf einen Wunsch an.'))),
    ]);
    composer.refresh();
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
          composer.forget();
          draw.fresh();
          update();
        },
      }, fresh[c.id] ? t('{circle} · {n} neu', { circle: c.name, n: fresh[c.id] }) : c.name))),
      h('p', { class: 'muted small' }, t('Jede Gruppe hat ihren eigenen Chat über {name}. Hier lesen nur Leute aus „{circle}“ mit.',
        { name: current.display_name, circle: name })));
  }

  update();
  if (wishId) requestAnimationFrame(() => composer.input.focus());
  return { node: h('div', { class: 'page chat' }, head, groupBar, list, composer.node), update };
}
