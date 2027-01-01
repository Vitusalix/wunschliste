// The frame around every screen: top bar, bottom tab bar, the bauble button and the "Darstellung" sheet.
// The look itself (colors, light/dark, Christmas) is handled by js/look.js (window.wishlistLook).
import { h, icon, avatar, sheet, toast } from './ui.js';
import { state, others, totalUnread, onChange, actions, canTranslate, canBuy, myShopping } from './store.js';
import { langOf } from './trtext.js';
import { t, tn, mark } from './i18n.js';
import { celebrate } from './fx.js';
import { logo } from './logo.js';
import { desk } from './desk.js';
import { moreButton } from './views/more.js';
import { waiting } from './join.js';
import { feedbackNews, newTickets, adminDotLabel } from './feedback.js';

const look = () => window.wishlistLook;

export function topBar() {
  return h('div', { class: 'topbar' },
    h('a', { class: 'brand', href: '#/' }, h('span', { class: 'brand-star', 'aria-hidden': 'true' }, logo()), 'Wunschliste'),
    deskNav(),
    h('nav', { class: 'top-actions' }, desk.matches ? [
      state.me.is_admin ? h('a', { class: 'btn ghost small', href: '#/admin' }, t('Verwaltung'), waiting().length
        ? h('span', { class: 'badge', 'aria-label': tn(waiting().length, '{n} wartet auf Freigabe', '{n} warten auf Freigabe') }, String(waiting().length)) : null,
        h('span', { class: 'badge dot admin-dot', hidden: !newTickets() }, h('span', { class: 'visually-hidden' }, adminDotLabel()))) : null,
      h('a', { class: 'btn ghost small icon-only', href: '#/termine', 'aria-label': t('Termine'), title: t('Termine') }, icon('calendar')),
      h('button', { class: 'btn ghost small icon-only', type: 'button', 'aria-label': t('Darstellung'), title: t('Darstellung'),
        onClick: openLookSheet }, icon('look')),
      h('a', { class: 'btn ghost small icon-only help-link', href: '#/hilfe', 'aria-label': t('Hilfe') }, '?',
        h('span', { class: 'badge help-news', hidden: !feedbackNews(), 'aria-label': t('Neue Antwort auf deine Rückmeldung') }, '!'))]
      : moreButton())); // a phone: one button with words
}

// Wide screen only (css/desktop.css): what the bottom bar does on a phone, plus everybody's list.
function deskNav() {
  const here = location.hash || '#/';
  const current = (href) => (here === href || (href !== '#/' && here.startsWith(`${href}/`)) ? 'page' : null);
  return h('nav', { class: 'desk-nav', 'aria-label': t('Hauptmenü') },
    TABS.map((tab) => h('a', { class: 'desk-link', href: tab.href, 'aria-current': current(tab.href) }, icon(tab.icon), t(tab.label),
      tab.key === 'chats' ? h('span', { class: 'badge desk-unread', hidden: !totalUnread(), 'aria-label': t('neue Nachrichten') }, String(totalUnread())) : null)),
    others().map((p) => h('a', { class: 'desk-link desk-person', href: `#/p/${p.id}`, title: p.display_name, 'aria-current': current(`#/p/${p.id}`) },
      avatar(p.display_name, 'small', p.photo_path), h('span', { class: 'desk-name' }, p.display_name))));
}

// "Meine Wünsche" and the chat keep their top bar when something changes, so the counter is set by itself.
onChange(() => document.querySelectorAll('.desk-unread').forEach((badge) => {
  badge.textContent = String(totalUnread());
  badge.hidden = !totalUnread();
}));

const TABS = [
  { key: 'home', href: '#/', icon: 'home', label: mark('Übersicht') },
  { key: 'me', href: '#/me', icon: 'star', label: mark('Meine Wünsche') },
  { key: 'shopping', href: '#/einkauf', icon: 'cart', label: mark('Einkauf') }, // the shopping list (Vitus 08.12.: own tab)
  { key: 'chats', href: '#/chats', icon: 'chat', label: mark('Chats') },
];

export function tabBar(active) {
  const unread = totalUnread();
  const toBuy = canBuy() ? myShopping().open : 0; // only with ticks (027), or the number could never go down
  return h('nav', { class: 'tabbar', 'aria-label': t('Bereiche') },
    h('div', { class: 'tabbar-inner' }, TABS.map((tab) => h('a', {
      class: 'tabbar-item', href: tab.href, 'aria-current': tab.key === active ? 'page' : null,
    }, icon(tab.icon), t(tab.label),
    tab.key === 'chats' && unread ? h('span', { class: 'badge', 'aria-label': tn(unread, '{n} neue Nachricht', '{n} neue Nachrichten') }, String(unread)) : null,
    tab.key === 'shopping' && toBuy ? h('span', { class: 'badge', 'aria-label': tn(toBuy, 'noch {n} zu kaufen', 'noch {n} zu kaufen') }, String(toBuy)) : null))));
}

// Bauble in the home header: switches the Christmas look on and off on this device.
export function christmasButton() {
  const on = look().currentLook() === 'xmas';
  const btn = h('button', { class: 'head-action', type: 'button', 'aria-pressed': String(on),
    'aria-label': t('Weihnachtsmodus'), title: t('Weihnachtsmodus') }, icon('bauble'));
  btn.addEventListener('click', () => {
    const turnOn = look().currentLook() !== 'xmas';
    const spot = btn.getBoundingClientRect();
    look().setLook(turnOn ? 'xmas' : 'edel');
    btn.setAttribute('aria-pressed', String(turnOn));
    if (turnOn) celebrate(spot);
    toast(turnOn ? t('Weihnachtsmodus an') : t('Weihnachtsmodus aus'));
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

// The app in my language, and what others write (wishes, ideas, chat) too (018). Saved for me, so it applies on every
// device. Once saved, js/app.js switches the screen; the names of the languages stay as they are.
function langChoice(draw) {
  return [
    choiceGroup(t('Sprache'), [['de', 'Deutsch'], ['en', 'English']], langOf(state.me), (value) => {
      if (value === langOf(state.me)) return;
      actions.setLang(value).then(draw, () => toast(t('Sprache nicht gespeichert, bitte noch einmal versuchen')));
    }),
    h('p', { class: 'field-hint' },
      t('Die App spricht diese Sprache. Was andere schreiben (Wünsche, Ideen, Chat), übersetzt eine KI, darunter kannst du immer das Original ansehen. Gilt für dich auf allen Geräten.')),
  ];
}

// The head of the sheet in the language just chosen (the rest is drawn by draw()).
function retitle(body) {
  const panel = body.closest('.sheet');
  if (!panel) return;
  panel.setAttribute('aria-label', t('Darstellung'));
  panel.querySelector('.sheet-head h2').textContent = t('Darstellung');
  const close = panel.querySelector('.sheet-head .btn');
  if (close) close.textContent = t('Schließen');
}

export function openLookSheet() {
  sheet(t('Darstellung'), () => {
    const body = h('div', { class: 'stack' });
    const draw = () => { retitle(body); body.replaceChildren(
      choiceGroup(t('Stil'), [['auto', t('Automatisch')], ['edel', t('Edel')], ['xmas', t('Edel Weihnachten')]],
        look().lookChoice(), (value) => { look().setLook(value); draw(); }),
      h('p', { class: 'field-hint' }, t('Automatisch heißt: vom 1. bis 26. Dezember Edel Weihnachten, sonst Edel.')),
      choiceGroup(t('Hell oder dunkel'), [['auto', t('Wie das Handy')], ['light', t('Hell')], ['dark', t('Dunkel')]],
        look().modeChoice(), (value) => { look().setMode(value); draw(); }),
      h('p', { class: 'field-hint' }, t('Gilt nur auf diesem Gerät.')),
      ...(canTranslate() ? langChoice(draw) : [])); };
    draw();
    return body;
  });
}
