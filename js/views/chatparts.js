// Pieces of the chat: message bubble, clickable links, reply quote, wish reference, wish picker.
import { t } from '../i18n.js';
import { h, icon, sheet, safeUrl, hostOf, relTime, avatar, toneOf } from '../ui.js';
import { state, person, nameOf, reservationOf, messageById, wishById } from '../store.js';
import { wishImage, pathsOf } from '../images.js';
import { showWish } from '../nav.js';
import { trSwitch } from '../trview.js';
import { isVoice, isVoiceOnly } from '../voice.js';
import { voicePlayer } from './voiceplay.js';

const URL_RE = /\bhttps?:\/\/[^\s<>"']+|\bwww\.[a-z0-9-]+\.[^\s<>"']+/gi;

// Text with web links turned into real links. Everything else stays plain text.
export function linkify(text) {
  const out = [];
  let last = 0;
  for (const match of text.matchAll(URL_RE)) {
    const raw = match[0].replace(/[),.;:!?»"']+$/, '');
    const href = safeUrl(/^https?:/i.test(raw) ? raw : `https://${raw}`);
    if (!href) continue;
    out.push(text.slice(last, match.index));
    out.push(h('a', { class: 'chat-link', href, target: '_blank', rel: 'noopener noreferrer' }, shortLink(href)));
    last = match.index + raw.length;
  }
  out.push(text.slice(last));
  return out;
}

function shortLink(href) {
  const url = new URL(href);
  const rest = decodeURIComponent(url.pathname + url.search).replace(/\/$/, '');
  const shown = hostOf(href) + rest;
  return shown.length > 38 ? `${shown.slice(0, 36)}…` : shown;
}

// What a message says in a line (lists, quotes): a recording as "🎤 Sprachnachricht".
export const messageText = (message) => (isVoiceOnly(message) ? `🎤 ${t('Sprachnachricht')}` : message?.body || '');

export function snippet(text, max = 70) {
  const flat = String(text || '').replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

// Status of a wish as the givers see it.
export function wishStatus(wish) {
  if (wish.gifted_at) return { text: t('verschenkt'), kind: 'taken' };
  if (wish.deleted_at) return { text: t('gelöscht'), kind: 'taken' };
  const res = reservationOf(wish.id);
  if (!res) return { text: t('noch frei'), kind: 'free' };
  if (res.reserved_by === state.me.id) return { text: t('du besorgst das'), kind: 'mine' };
  return { text: t('{name} besorgt das', { name: nameOf(res.reserved_by) }), kind: 'taken' };
}

// Small card for a wish inside a message or above the composer.
export function wishRef(wish, { link = true } = {}) {
  const paths = pathsOf(wish);
  const status = wishStatus(wish);
  const inner = [
    paths.length ? wishImage(paths[0], 'wish-ref-img') : h('span', { class: 'wish-ref-icon' }, icon('gift')),
    h('span', { class: 'wish-ref-text' },
      h('span', { class: 'wish-ref-title' }, wish.title),
      h('span', { class: `pill small ${status.kind}` }, status.text)),
  ];
  if (!link) return h('span', { class: 'wish-ref' }, inner);
  return h('button', { class: 'wish-ref', type: 'button', 'aria-label': t('Wunsch ansehen: {title}', { title: wish.title }),
    onClick: (event) => {
      event.stopPropagation();
      showWish(wish.owner_id, wish.id);
    } }, inner);
}

function quote(message, rows) {
  const original = rows ? rows.find((m) => m.id === message.reply_to) : messageById(message.reply_to);
  if (!original) return null;
  return h('button', { class: 'quote', type: 'button', onClick: (event) => {
    event.stopPropagation();
    const target = document.getElementById(`m-${original.id}`);
    if (!target) return;
    target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    target.classList.add('flash');
    setTimeout(() => target.classList.remove('flash'), 1600);
  } },
  h('span', { class: 'quote-name' }, nameOf(original.author_id)),
  h('span', { class: 'quote-text' }, snippet(messageText(original), 90)));
}

// Messages of one person in a row are one group (06.12.2026, Vitus: A + C): name and picture only above the first.
const GROUP_MS = 10 * 60_000;
export const startsGroup = (message, before) => !before || before.author_id !== message.author_id
  || Date.parse(message.created_at) - Date.parse(before.created_at) > GROUP_MS;

// onTap(message) opens the actions (reply, copy, delete). first: the first of a group (the name in the person's color).
// kind and rows: for a chat between two (031), whose messages are not in state.messages.
export function bubble(message, onTap, first = true, { kind = 'messages', rows = null } = {}) {
  const mine = message.author_id === state.me.id;
  const author = person(message.author_id);
  const who = author?.display_name || '?';
  const wish = message.wish_id ? wishById(message.wish_id) : null;
  const name = mine ? t('Du') : h('span', { class: `bubble-name ${toneOf(who)}` }, nameOf(message.author_id));
  const body = h('div', { class: 'bubble-body', role: 'button', tabindex: '0',
    'aria-label': t('Nachricht: antworten oder mehr') },
  // the rest of a group says who and when only to screen readers
  h('div', { class: first ? 'bubble-meta' : 'bubble-meta visually-hidden' }, name, ' · ', relTime(message.created_at)),
  message.reply_to ? quote(message, rows) : null,
  wish ? wishRef(wish) : null,
  isVoice(message) ? voicePlayer(message) : null,
  isVoiceOnly(message) ? null : h('div', { class: 'bubble-text' }, linkify(message.body)),
  isVoiceOnly(message) ? null : trSwitch(kind, message),
  h('button', { class: 'bubble-more', type: 'button', 'aria-label': mine ? t('Antworten oder löschen') : t('Antworten oder kopieren'),
    onClick: () => onTap(message) }, h('span', { 'aria-hidden': 'true' }, '⋮')));
  body.addEventListener('click', (event) => {
    if (event.target.closest('a, button')) return;
    onTap(message);
  });
  body.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && event.target === body) onTap(message);
  });
  return h('li', { class: `bubble ${mine ? 'mine' : ''} ${first ? 'first' : 'more'}`, id: `m-${message.id}` },
    mine ? null : first ? avatar(who, 'small', author?.photo_path) : h('span', { class: 'bubble-gap', 'aria-hidden': 'true' }),
    body);
}

// Sheet listing the open wishes of this list. Resolves with the chosen wish id (or undefined).
export function pickWish(ownerId) {
  const wishes = state.wishes.filter((w) => w.owner_id === ownerId && !w.gifted_at && !w.deleted_at);
  return sheet(t('Über welchen Wunsch?'), (close) => h('div', { class: 'stack' },
    wishes.length
      ? h('ul', { class: 'pick-list' }, wishes.map((wish) => h('li', null,
        h('button', { class: 'pick-item', type: 'button', onClick: () => close(wish.id) }, wishRef(wish, { link: false })))))
      : h('p', { class: 'muted' }, t('Auf dieser Liste steht noch kein Wunsch.'))));
}
