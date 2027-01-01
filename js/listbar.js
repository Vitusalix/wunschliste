// What both list screens share: the bar with sorting and view, the number, and the slim row. Order and prices: listview.js.
// On a wide screen (desk.js) the rows stand on the left and the chosen wish is shown in full on the right.
import { h, icon } from './ui.js';
import { pathsOf, wishImage } from './images.js';
import { shownPrice } from './price.js';
import { desk } from './desk.js';
import { SORTS, VIEWS, sortWishes, mixedCurrencies, loadChoice, saveChoice } from './listview.js';
import { arrange, flatten, orTitle } from './orview.js';
import { FILTERS, counts, visible } from './listfilter.js';
import { t, tn } from './i18n.js';

const storage = (() => { try { return localStorage; } catch { return null; } })();
const choice = loadChoice(storage);
const opened = new Set(); // slim rows that are unfolded stay so while the app is open
const picked = new Map(); // wide screen: the wish shown on the right, per list
const filters = new Map(); // which wishes of somebody else's list are shown: { name, kept }, per list while the app is open
let focus = null; // wide screen: which task of which wish had the focus, because the lists are redrawn every minute

export const isSlim = () => choice.view === 'slim' || desk.matches;
export const pickWish = (key, id) => picked.set(key, id);
// Somebody is led to one wish of this list: it must not be hidden.
export const showAllWishes = (key) => filters.delete(key);

// Four squares and four lines, drawn here because only this bar needs them.
function glyph(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', { big: 'M4 4h16v7H4zM4 15h16v5H4z', slim: 'M4 6h16M4 10h16M4 14h16M4 18h16', down: 'M6 9l6 6 6-6' }[name]);
  svg.append(path);
  return svg;
}

// cards(sorted) builds the list elements, detail(wish, n) the right side of a wide screen; key tells the lists apart.
// cards gets a second function, the number of a wish in the whole list: a filter changes no numbers.
// filter: { who(wish), me } adds "Alle | Frei | Von mir" (listfilter.js), only on a list I give from.
// groupHead(wishes) is what stands above an or-group (orview.js): its wishes come one after the other, framed together.
// The returned node has fill(wishes): only the cards are replaced, so that an open picker keeps standing when something
// changes in the background.
export function wishSection(wishes, cards, { key = '', detail = () => [], groupHead = () => [], filter = null } = {}) {
  let current = wishes;
  let shown; // wide screen: the wish on the right
  const list = h('ul', { class: 'cards' });
  const panel = h('section', { class: 'wish-detail', 'aria-label': t('Ausgewählter Wunsch') });
  const hint = h('p', { class: 'sort-hint' }, t('Euro und Dollar stehen getrennt, sie werden nicht umgerechnet.'));
  const pick = h('select', { class: 'sort-pick', 'aria-label': t('Sortieren') },
    SORTS.map(([name, text]) => h('option', { value: name }, t(text))));
  pick.value = choice.sort;
  pick.addEventListener('change', () => { choice.sort = pick.value; changed(); });
  const views = VIEWS.map(([name, text]) => h('button', { type: 'button', class: 'view-pick', 'aria-label': t('Ansicht {name}', { name: t(text) }),
    title: t(text), onClick: () => { choice.view = name; changed(); } }, glyph(name)));
  const bar = h('div', { class: 'list-bar' },
    h('span', { class: 'sort-box' }, pick, glyph('down')),
    h('span', { class: 'view-box', role: 'group', 'aria-label': t('Ansicht') }, views));
  const filterBar = filter && h('div', { class: 'list-filter', role: 'group', 'aria-label': t('Welche Wünsche') },
    FILTERS.map(([name, text]) => h('button', { type: 'button', 'data-filter': name, onClick: () => {
      filters.set(key, { name, kept: new Set() });
      tidy = true;
      draw();
    } }, t(text), ' ', h('span', { class: 'list-filter-count' }))));
  const rest = filter && h('p', { class: 'filter-rest' });
  const chosen = () => (filter && filters.get(key)) || { name: 'all', kept: new Set() };
  // A new visit, not a redraw after a tap: then only what fits is shown, also what was kept before.
  let tidy = document.querySelector('main .wish-section')?.dataset.key !== key;
  if (tidy) chosen().kept.clear();
  let numbers = new Map();
  const blocks = () => {
    const all = arrange(sortWishes(current, choice.sort));
    numbers = new Map(flatten(all).map((wish, i) => [wish.id, i + 1]));
    const now = chosen();
    const shownNow = filter ? visible(all, now.name, filter.who, filter.me, now.kept) : all;
    if (filter) drawFilter(all, shownNow, now.name);
    return shownNow;
  };
  function drawFilter(all, shownNow, name) {
    const sum = counts(all, filter.who, filter.me);
    filterBar.hidden = all.length < 2;
    filterBar.querySelectorAll('button').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.filter === name));
      button.lastElementChild.textContent = sum[button.dataset.filter];
    });
    const more = all.length - shownNow.length;
    rest.hidden = !more;
    rest.textContent = [shownNow.length ? '' : name === 'free' ? t('Hier ist gerade nichts mehr frei.') : t('Du besorgst hier noch nichts.'),
      tn(more, '{n} weiterer unter „Alle“', '{n} weitere unter „Alle“')].filter(Boolean).join(' ');
  }
  const draw = () => {
    views.forEach((button, i) => button.setAttribute('aria-pressed', String(VIEWS[i][0] === choice.view)));
    node.classList.toggle('is-slim', isSlim());
    bar.hidden = current.length < 2;
    hint.hidden = !['cheap', 'dear'].includes(choice.sort) || !mixedCurrencies(current);
    const all = blocks();
    // The chosen wish (wide screen) is hidden by a filter just picked: the first one shown is the chosen one.
    if (tidy && chosen().name !== 'all' && !flatten(all).some((wish) => wish.id === picked.get(key))) picked.delete(key);
    tidy = false;
    const items = cards(flatten(all), (wish) => numbers.get(wish.id));
    let next = 0;
    list.replaceChildren(...all.map((block) => {
      const own = items.slice(next, next += block.wishes.length);
      return block.group ? orGroup(block, own, groupHead) : own[0];
    }));
    if (desk.matches) showDetail();
  };
  const changed = () => { saveChoice(storage, choice); draw(); };
  const node = h('section', { class: 'wish-section', 'data-key': key }, filterBar, bar, hint, list, rest);
  node.fill = (next) => { current = next; draw(); };

  // ---------- wide screen ----------
  const rows = () => [...list.querySelectorAll('.slim-row')];
  function showDetail() {
    const sorted = flatten(blocks());
    // What is shown counts as chosen, the first one, too: never let another wish slip in under somebody's mouse because the
    // list has changed. Is the chosen one gone, the next choice is up to the person.
    if (!picked.has(key) && sorted.length) picked.set(key, sorted[0].id);
    if (picked.has(key) && !sorted.some((wish) => wish.id === picked.get(key))) picked.set(key, null);
    const at = sorted.findIndex((wish) => wish.id === picked.get(key));
    shown = sorted[at]?.id;
    const top = panel.scrollTop;
    rows().forEach((row, i) => row.setAttribute('aria-current', String(i === at)));
    panel.replaceChildren(...(sorted[at] ? detail(sorted[at], numbers.get(sorted[at].id)) : [h('p', { class: 'muted' }, t('Diesen Wunsch gibt es hier nicht mehr. Wähl links einen anderen.'))])
      .flat(Infinity).filter(Boolean));
    panel.scrollTop = top;
    panel.hidden = !sorted.length;
  }
  if (desk.matches) {
    node.append(panel);
    list.addEventListener('wish-pick', (event) => {
      picked.set(key, event.detail);
      panel.scrollTop = 0;
      showDetail();
    });
    list.addEventListener('keydown', (event) => {
      const at = rows().indexOf(document.activeElement);
      const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows().length - 1 }[event.key];
      if (at < 0 || to === undefined) return;
      event.preventDefault();
      const row = rows()[to];
      if (row) { row.focus(); row.click(); }
    });
    // The focus comes back to the same task of the same wish only. By place it would land on "Doch nicht" after
    // "Ich besorge das", and the space bar would give the present away. Otherwise: the row of the chosen wish, a harmless place.
    const stops = () => [...node.querySelectorAll('button, a[href], select')];
    const label = (el) => `${el.tagName} ${el.getAttribute('aria-label') || el.textContent.replace(/\(\d+\)/, '')} ${el.getAttribute('href') || ''}`;
    const task = (el) => (el.matches('.slim-row') ? `row ${el.closest('li').dataset.wish}`
      : el.dataset.filter ? `filter ${el.dataset.filter}` : panel.contains(el) ? `${shown} ${label(el)}` : `bar ${label(el)}`);
    const again = (what) => stops().find((el) => task(el) === what)
      || rows().find((row) => row.getAttribute('aria-current') === 'true');
    node.addEventListener('focusin', (event) => { focus = { key, what: task(event.target) }; });
    node.addEventListener('focusout', (event) => setTimeout(() => { if (event.target.isConnected && !node.contains(document.activeElement)) focus = null; }));
    node.refocus = () => { if (focus?.key === key && document.activeElement === document.body) again(focus.what)?.focus({ preventScroll: true }); };
    queueMicrotask(node.refocus); // by then the screen has been put in place
    // A wish tapped in the chat is the chosen one, too: nav.js lets its row glow once the list is on the screen.
    new MutationObserver(() => {
      const called = list.querySelector('.flash')?.id.replace(/^w-/, '');
      if (called && called !== picked.get(key)) { picked.set(key, called); showDetail(); }
    }).observe(list, { attributes: true, subtree: true, attributeFilter: ['class'] });
  }
  draw();
  return node;
}

// The wishes of an or-group in one frame, with "oder" between them (list.css). The "oder" is only drawn: a screen reader
// hears it in the name of the list.
function orGroup(block, items, head) {
  const title = orTitle(block.wishes);
  const between = items.flatMap((item, i) => (i ? [h('li', { class: 'or-sep', 'aria-hidden': 'true' }, t('oder')), item] : [item]));
  return h('li', { class: 'or-group', 'data-group': block.group },
    h('div', { class: 'or-head' }, h('span', { class: 'or-label' }, t('Eins davon reicht')), head(block.wishes)),
    h('ul', { class: 'cards or-members', 'aria-label': t('Eins davon reicht: {title}', { title }) }, between));
}

export const wishNo = (n) => h('span', { class: 'wish-no' }, `${n}.`);

const star = (wish) => (wish.favorite ? h('span', { class: 'fav', title: t('Herzenswunsch') }, '★') : null);

// Heading of the right side.
export const detailTitle = (wish, n) => h('h2', { class: 'detail-title' }, wishNo(n), star(wish), wish.title);

// One line per wish; tapping unfolds everything (wide screen: chooses it). status: { kind, text } or null (the own list
// knows nothing about it). props: class and id of the list element. body(): the same content as in the big view.
export function slimRow(wish, n, { status = null, body, props = {} }) {
  const paths = pathsOf(wish);
  const content = h('div', { class: 'wish-body' });
  const button = h('button', { class: 'slim-row', type: 'button' },
    h('span', { class: 'wish-no' }, String(n)),
    h('span', { class: 'slim-pic' }, paths.length ? wishImage(paths[0], 'slim-img') : icon('gift')),
    h('span', { class: 'slim-text' },
      h('span', { class: 'slim-title' }, star(wish), wish.title),
      h('span', { class: 'slim-meta' },
        h('span', null, wish.price ? shownPrice(wish.price) : t('ohne Preis')),
        status ? h('span', { class: `slim-status ${status.kind}` }, status.text) : null)),
    glyph('down'));
  const item = h('li', { ...props, 'data-wish': wish.id, class: `card wish slim ${props.class || ''}` }, button, content);
  const show = () => {
    const open = !desk.matches && opened.has(wish.id);
    if (!desk.matches) button.setAttribute('aria-expanded', String(open));
    item.classList.toggle('open', open);
    content.hidden = !open;
    content.replaceChildren(...(open ? body().flat(Infinity).filter(Boolean) : []));
  };
  button.addEventListener('click', () => {
    if (desk.matches) {
      item.dispatchEvent(new CustomEvent('wish-pick', { bubbles: true, detail: wish.id }));
      return;
    }
    if (!opened.delete(wish.id)) opened.add(wish.id);
    show();
  });
  show();
  return item;
}
