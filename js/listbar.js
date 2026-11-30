// What both list screens share: the bar with sorting and view, the number, and the slim row. Order and prices: listview.js.
import { h, icon } from './ui.js';
import { pathsOf, wishImage } from './images.js';
import { shownPrice } from './price.js';
import { SORTS, VIEWS, sortWishes, mixedCurrencies, loadChoice, saveChoice } from './listview.js';

const storage = (() => { try { return localStorage; } catch { return null; } })();
const choice = loadChoice(storage);
const opened = new Set(); // slim rows that are unfolded stay so while the app is open

export const isSlim = () => choice.view === 'slim';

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

// cards(sorted) builds the list elements. The returned node has fill(wishes): only the cards are replaced, so that an open
// picker keeps standing when something changes in the background.
export function wishSection(wishes, cards) {
  let current = wishes;
  const list = h('ul', { class: 'cards' });
  const hint = h('p', { class: 'sort-hint' }, 'Euro und Dollar stehen getrennt, sie werden nicht umgerechnet.');
  const pick = h('select', { class: 'sort-pick', 'aria-label': 'Sortieren' },
    SORTS.map(([key, text]) => h('option', { value: key }, text)));
  pick.value = choice.sort;
  pick.addEventListener('change', () => { choice.sort = pick.value; changed(); });
  const views = VIEWS.map(([key, text]) => h('button', { type: 'button', class: 'view-pick', 'aria-label': `Ansicht ${text}`,
    title: text, onClick: () => { choice.view = key; changed(); } }, glyph(key)));
  const bar = h('div', { class: 'list-bar' },
    h('span', { class: 'sort-box' }, pick, glyph('down')),
    h('span', { class: 'view-box', role: 'group', 'aria-label': 'Ansicht' }, views));
  const draw = () => {
    views.forEach((button, i) => button.setAttribute('aria-pressed', String(VIEWS[i][0] === choice.view)));
    node.classList.toggle('is-slim', isSlim());
    bar.hidden = current.length < 2;
    hint.hidden = !['cheap', 'dear'].includes(choice.sort) || !mixedCurrencies(current);
    list.replaceChildren(...cards(sortWishes(current, choice.sort)));
  };
  const changed = () => { saveChoice(storage, choice); draw(); };
  const node = h('section', { class: 'wish-section' }, bar, hint, list);
  node.fill = (next) => { current = next; draw(); };
  draw();
  return node;
}

export const wishNo = (n) => h('span', { class: 'wish-no' }, `${n}.`);

const star = (wish) => (wish.favorite ? h('span', { class: 'fav', title: 'Herzenswunsch' }, '★') : null);

// One line per wish; tapping unfolds everything. status: { kind, text } or null (the own list knows nothing about it).
// props: class and id of the list element. body(): the same content as in the big view.
export function slimRow(wish, n, { status = null, body, props = {} }) {
  const paths = pathsOf(wish);
  const content = h('div', { class: 'wish-body' });
  const button = h('button', { class: 'slim-row', type: 'button' },
    h('span', { class: 'wish-no' }, String(n)),
    h('span', { class: 'slim-pic' }, paths.length ? wishImage(paths[0], 'slim-img') : icon('gift')),
    h('span', { class: 'slim-text' },
      h('span', { class: 'slim-title' }, star(wish), wish.title),
      h('span', { class: 'slim-meta' },
        h('span', null, wish.price ? shownPrice(wish.price) : 'ohne Preis'),
        status ? h('span', { class: `slim-status ${status.kind}` }, status.text) : null)),
    glyph('down'));
  const item = h('li', { ...props, class: `card wish slim ${props.class || ''}` }, button, content);
  const show = () => {
    const open = opened.has(wish.id);
    button.setAttribute('aria-expanded', String(open));
    item.classList.toggle('open', open);
    content.hidden = !open;
    content.replaceChildren(...(open ? body().flat(Infinity).filter(Boolean) : []));
  };
  button.addEventListener('click', () => {
    if (!opened.delete(wish.id)) opened.add(wish.id);
    show();
  });
  show();
  return item;
}
