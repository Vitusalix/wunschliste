// News from the admins to everyone (026): a banner on the overview until it is tapped away, and all of them on
// #/neuigkeiten (from "?", from the banner and from a push). Nobody answers. What was seen stays on this device
// (js/newsmem.js). Without 026 on the server none of this shows.
import { t } from '../i18n.js';
import { h, icon, relTime } from '../ui.js';
import { state, nameOf, canNews } from '../store.js';
import { suffix } from '../supa.js';
import { bannerNews, firstSeen, seenUpTo } from '../newsmem.js';
import { trSwitch } from '../trview.js';
import { linkify } from './chatparts.js';

const KEY = `wunschliste-news${suffix}`;
function seen() {
  let value = null;
  try { value = localStorage.getItem(KEY); } catch { /* no storage: everything counts as seen */ }
  if (value === null) {
    value = firstSeen(state.news);
    remember(value);
  }
  return value;
}
function remember(value) {
  try { localStorage.setItem(KEY, value); } catch { /* storage full or off */ }
}

// All news seen up to the newest one, e.g. after reading them or after writing one myself.
export function markNewsSeen() {
  if (canNews()) remember(seenUpTo(state.news, seen()));
}

const byline = (item) => h('div', { class: 'news-meta' },
  t('{name} · {when}', { name: nameOf(item.author_id), when: relTime(item.created_at) }));

export function newsBanner() {
  if (!canNews() || !state.loaded) return null;
  const item = bannerNews(state.news, seen());
  if (!item) return null;
  const node = h('section', { class: 'card news-banner', 'aria-label': t('Neuigkeit') },
    h('div', { class: 'news-head' },
      h('span', { class: 'news-icon', 'aria-hidden': 'true' }, icon('bell')),
      h('div', { class: 'grow' }, h('strong', null, t('Neuigkeit')), byline(item)),
      h('button', { class: 'context-close', type: 'button', 'aria-label': t('Neuigkeit ausblenden'), onClick: () => {
        markNewsSeen();
        node.remove();
      } }, '×')),
    h('p', { class: 'news-body' }, linkify(item.body)),
    trSwitch('news', item),
    h('a', { class: 'news-all', href: '#/neuigkeiten' }, t('Alle Neuigkeiten')));
  return node;
}

export function renderNews() {
  markNewsSeen(); // the banner is done with as soon as this page is open
  const items = canNews() ? state.news : [];
  return h('div', { class: 'page' },
    h('header', { class: 'page-head' },
      h('a', { class: 'back', href: '#/hilfe' }, icon('back'), t('Hilfe')),
      h('h1', null, t('Neuigkeiten'))),
    h('p', { class: 'muted' }, t('Kurze Nachrichten aus der Verwaltung an alle. Antworten geht hier nicht.')),
    items.length
      ? h('ul', { class: 'cards news-list' }, items.map((item) => h('li', { class: 'card stack' },
        byline(item), h('p', { class: 'news-body' }, linkify(item.body)), trSwitch('news', item))))
      : h('p', { class: 'muted' }, t('Noch keine Neuigkeiten.')));
}
