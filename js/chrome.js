// The frame around every screen: top bar, bottom tab bar, the bauble button and the "Darstellung" sheet.
// The look itself (colors, light/dark, Christmas) is handled by js/look.js (window.wishlistLook).
import { h, icon, avatar, sheet, toast } from './ui.js';
import { state, others, totalUnread, onChange, actions, canTranslate } from './store.js';
import { langOf } from './trtext.js';
import { celebrate } from './fx.js';
import { logo } from './logo.js';
import { waiting } from './join.js';

const look = () => window.wishlistLook;

export function topBar() {
  return h('div', { class: 'topbar' },
    h('a', { class: 'brand', href: '#/' }, h('span', { class: 'brand-star', 'aria-hidden': 'true' }, logo()), 'Wunschliste'),
    deskNav(),
    h('nav', { class: 'top-actions' },
      state.me.is_admin ? h('a', { class: 'btn ghost small', href: '#/admin' }, 'Verwaltung', waiting().length
        ? h('span', { class: 'badge', 'aria-label': `${waiting().length} warten auf Freigabe` }, String(waiting().length)) : null) : null,
      h('a', { class: 'btn ghost small icon-only', href: '#/termine', 'aria-label': 'Termine', title: 'Termine' }, icon('calendar')),
      h('button', { class: 'btn ghost small icon-only', type: 'button', 'aria-label': 'Darstellung', title: 'Darstellung',
        onClick: openLookSheet }, icon('look')),
      h('a', { class: 'btn ghost small icon-only', href: '#/hilfe', 'aria-label': 'Hilfe' }, '?')));
}

// Wide screen only (css/desktop.css): what the bottom bar does on a phone, plus everybody's list.
function deskNav() {
  const here = location.hash || '#/';
  const current = (href) => (here === href || (href !== '#/' && here.startsWith(`${href}/`)) ? 'page' : null);
  return h('nav', { class: 'desk-nav', 'aria-label': 'Hauptmenü' },
    TABS.map((tab) => h('a', { class: 'desk-link', href: tab.href, 'aria-current': current(tab.href) }, icon(tab.icon), tab.label,
      tab.key === 'chats' ? h('span', { class: 'badge desk-unread', hidden: !totalUnread(), 'aria-label': 'neue Nachrichten' }, String(totalUnread())) : null)),
    others().map((p) => h('a', { class: 'desk-link desk-person', href: `#/p/${p.id}`, title: p.display_name, 'aria-current': current(`#/p/${p.id}`) },
      avatar(p.display_name, 'small', p.photo_path), h('span', { class: 'desk-name' }, p.display_name))));
}

// "Meine Wünsche" and the chat keep their top bar when something changes, so the counter is set by itself.
onChange(() => document.querySelectorAll('.desk-unread').forEach((badge) => {
  badge.textContent = String(totalUnread());
  badge.hidden = !totalUnread();
}));

const TABS = [
  { key: 'home', href: '#/', icon: 'home', label: 'Übersicht' },
  { key: 'me', href: '#/me', icon: 'star', label: 'Meine Wünsche' },
  { key: 'chats', href: '#/chats', icon: 'chat', label: 'Chats' },
];

export function tabBar(active) {
  const unread = totalUnread();
  return h('nav', { class: 'tabbar', 'aria-label': 'Bereiche' },
    h('div', { class: 'tabbar-inner' }, TABS.map((tab) => h('a', {
      class: 'tabbar-item', href: tab.href, 'aria-current': tab.key === active ? 'page' : null,
    }, icon(tab.icon), tab.label,
    tab.key === 'chats' && unread ? h('span', { class: 'badge', 'aria-label': `${unread} neue Nachrichten` }, String(unread)) : null))));
}

// Bauble in the home header: switches the Christmas look on and off on this device.
export function christmasButton() {
  const on = look().currentLook() === 'xmas';
  const btn = h('button', { class: 'head-action', type: 'button', 'aria-pressed': String(on),
    'aria-label': 'Weihnachtsmodus', title: 'Weihnachtsmodus' }, icon('bauble'));
  btn.addEventListener('click', () => {
    const turnOn = look().currentLook() !== 'xmas';
    const spot = btn.getBoundingClientRect();
    look().setLook(turnOn ? 'xmas' : 'edel');
    btn.setAttribute('aria-pressed', String(turnOn));
    if (turnOn) celebrate(spot);
    toast(turnOn ? 'Weihnachtsmodus an' : 'Weihnachtsmodus aus');
  });
  return btn;
}

function choiceGroup(label, options, current, onPick) {
  const id = `choice-${label.replace(/\W/g, '')}`;
  return h('div', { class: 'field' },
    h('span', { class: 'field-label', id }, label),
    h('div', { class: 'choice', role: 'radiogroup', 'aria-labelledby': id },
      options.map(([value, text]) => h('button', { type: 'button', role: 'radio',
        'aria-checked': String(value === current), onClick: () => onPick(value) }, text))));
}

// What others write (wishes, ideas, chat) in my language (018). Saved for me, so it applies on every device.
function langChoice(draw) {
  return [
    choiceGroup('Sprache', [['de', 'Deutsch'], ['en', 'English']], langOf(state.me), (value) => {
      if (value === langOf(state.me)) return;
      actions.setLang(value).then(draw, () => toast('Sprache nicht gespeichert, bitte noch einmal versuchen'));
    }),
    h('p', { class: 'field-hint' }, 'Was andere schreiben (Wünsche, Ideen, Chat), zeigt die App in dieser Sprache, '
      + 'übersetzt von einer KI. Darunter kannst du immer das Original ansehen. Gilt für dich auf allen Geräten.'),
  ];
}

export function openLookSheet() {
  sheet('Darstellung', () => {
    const body = h('div', { class: 'stack' });
    const draw = () => body.replaceChildren(
      choiceGroup('Stil', [['auto', 'Automatisch'], ['edel', 'Edel'], ['xmas', 'Edel Weihnachten']],
        look().lookChoice(), (value) => { look().setLook(value); draw(); }),
      h('p', { class: 'field-hint' }, 'Automatisch heißt: vom 1. bis 26. Dezember Edel Weihnachten, sonst Edel.'),
      choiceGroup('Hell oder dunkel', [['auto', 'Wie das Handy'], ['light', 'Hell'], ['dark', 'Dunkel']],
        look().modeChoice(), (value) => { look().setMode(value); draw(); }),
      h('p', { class: 'field-hint' }, 'Gilt nur auf diesem Gerät.'),
      ...(canTranslate() ? langChoice(draw) : []));
    draw();
    return body;
  });
}
