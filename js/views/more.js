// "Mehr" at the top right on a phone (Vitus 01.01.2027): one button with words instead of three signs, and behind it
// everything that is not in the bar at the bottom. A wide screen has the room and keeps its buttons (chrome.js).
import { h, icon, sheet } from '../ui.js';
import { t, tn, lang } from '../i18n.js';
import { state, canNews, canTranslate } from '../store.js';
import { openLookSheet } from '../chrome.js';
import { waiting } from '../join.js';
import { feedbackNews, newTickets, adminDotLabel } from '../feedback.js';
import { loadEvents } from '../mail.js';
import { describe, sortEvents, todayIso } from '../events.js';
import { hasMoney, moneyMeta } from './money.js';

// The marks: how many people wait for an admin, new feedback (red dot), an answer to my own feedback ("!").
const waitingBadge = () => (state.me.is_admin && waiting().length
  ? h('span', { class: 'badge', 'aria-label': tn(waiting().length, '{n} wartet auf Freigabe', '{n} warten auf Freigabe') }, String(waiting().length)) : null);
const ticketsDot = () => (state.me.is_admin
  ? h('span', { class: 'badge dot admin-dot', hidden: !newTickets() }, h('span', { class: 'visually-hidden' }, adminDotLabel())) : null);
const answerBadge = () => h('span', { class: 'badge help-news', hidden: !feedbackNews(), 'aria-label': t('Neue Antwort auf deine Rückmeldung') }, '!');

export const moreButton = () => h('button', { class: 'btn ghost small more-button', type: 'button', onClick: openMore },
  icon('menu'), t('Mehr'), answerBadge(), waitingBadge(), ticketsDot());

const lookMeta = () => [{ auto: t('Wie das Handy'), light: t('Hell'), dark: t('Dunkel') }[window.wishlistLook.modeChoice()],
  canTranslate() ? { de: 'Deutsch', en: 'English' }[lang()] : null].filter(Boolean).join(', ');

// "Geburtstag Juna, in 45 Tagen": comes a moment later, the line has its words already.
async function nextEvent(line) {
  try {
    const today = todayIso();
    const next = sortEvents(await loadEvents(), today)[0];
    if (next) line.textContent = t('Nächster: {title}, {when}', { title: next.title, when: describe(next, today).when });
  } catch (error) { console.warn('events not loaded', error); }
}

function openMore() {
  sheet(t('Mehr'), (close) => {
    const entry = (sign, title, meta, go, ...marks) => {
      const inner = [h('span', { class: 'more-sign' }, icon(sign)),
        h('span', { class: 'grow' }, h('span', { class: 'more-title' }, title), h('span', { class: 'more-meta' }, meta)), marks,
        h('span', { class: 'chev', 'aria-hidden': 'true' }, '›')];
      return h('li', null, typeof go === 'string'
        ? h('a', { class: 'more-item', href: go, onClick: () => close() }, inner)
        : h('button', { class: 'more-item', type: 'button', onClick: () => { close(); go(); } }, inner));
    };
    const dates = h('span', null, t('Geburtstage und Feste'));
    nextEvent(dates);
    return h('ul', { class: 'more-list' },
      entry('calendar', t('Termine'), dates, '#/termine'),
      hasMoney() ? entry('euro', t('Was zahle ich an wen'), moneyMeta(), '#/geld') : null,
      entry('look', canTranslate() ? t('Darstellung und Sprache') : t('Darstellung'), lookMeta(), openLookSheet),
      canNews() ? entry('bell', t('Neuigkeiten'), t('Was neu in der App ist'), '#/neuigkeiten') : null,
      entry('help', t('Hilfe und Feedback'), t('So funktioniert’s, Fehler melden'), '#/hilfe', answerBadge()),
      state.me.is_admin ? entry('gear', t('Verwaltung'), t('Leute, Gruppen, Rückmeldungen'), '#/admin', waitingBadge(), ticketsDot()) : null);
  });
}
