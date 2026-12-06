// The preview of a list the AI sorted: every wish with name and note to correct, then everything that became no wish.
import { h, hostOf } from './ui.js';
import { t, mark } from './i18n.js';
import { LIMITS } from './importlist.js';
import { mergeItems, problemOf, withLost } from './aisort.js';
import { personal, OWN_LINK } from './ownlink.js';
import { markKnown } from './already.js';

const KIND = { ignored: mark('weggelassen'), unassigned: mark('nicht zugeordnet'), link: mark('Link ohne Wunsch') };

function checkItem(item) {
  item.problem = personal(item.title, item.url, item.price, item.note) ? OWN_LINK : problemOf(item);
  if (item.problem) item.checked = false;
}

function wishRow(result, index, prepared, update, refresh, again) {
  const item = result.items[index];
  const box = h('input', { type: 'checkbox', checked: item.checked, disabled: Boolean(item.problem), 'aria-label': t('Übernehmen') });
  box.addEventListener('change', () => { item.checked = box.checked; item.off = false; update(); });
  const known = h('span', { class: 'import-known' });
  const sync = () => { known.textContent = item.known?.text || ''; box.checked = item.checked; };
  sync();
  const name = h('input', { class: 'import-name', type: 'text', value: item.title, maxlength: LIMITS.title, 'aria-label': t('Name'),
    placeholder: item.url ? t('Name wird im Shop gesucht') : t('Name') });
  const edited = (el, key) => el.addEventListener('change', () => {
    const before = item.problem;
    item[key] = el.value.trim();
    item.edited = true;
    checkItem(item);
    // Redrawing now would swallow the tap on the next button, which is why this only happens if something changes.
    if (item.problem !== before) refresh();
    else { again(); update(); }
  });
  edited(name, 'title');
  const note = item.note ? h('textarea', { class: 'import-note-edit', rows: 2, maxlength: LIMITS.note, 'aria-label': t('Notiz'), value: item.note }) : null;
  if (note) edited(note, 'note');
  const facts = [item.price, item.url ? (item.title ? hostOf(item.url) : null) : null, item.why].filter(Boolean).join(' · ');
  const lost = !item.edited && item.lost.length ? h('div', { class: 'import-lost' },
    h('span', null, t('Fehlt noch aus deinem Text: {words}', { words: item.lost.map((w) => t('„{w}“', { w })).join(', ') })),
    h('button', { class: 'btn ghost small', type: 'button', onClick: () => {
      Object.assign(item, withLost(item, prepared));
      checkItem(item);
      refresh();
    } }, t('In die Notiz'))) : null;
  const row = h('li', { class: 'import-ai' }, box, h('div', { class: 'grow' },
    name, known, facts ? h('span', { class: 'muted small' }, facts) : null, note,
    [...item.hints, item.problem].filter(Boolean).map((text) => h('span', { class: 'import-problem' }, t(text))), lost,
    index ? h('button', { class: 'btn ghost small import-merge', type: 'button', onClick: () => {
      result.items = mergeItems(result.items, index);
      checkItem(result.items[index - 1]);
      refresh();
    } }, t('Mit dem vorigen zusammenlegen')) : null));
  return { row, sync };
}

function leftoverRow(left, update) {
  const box = h('input', { type: 'checkbox', checked: left.checked, disabled: !left.item });
  box.addEventListener('change', () => { left.checked = box.checked; update(); });
  return h('li', null, h('label', { class: 'check' }, box, h('span', { class: 'grow' },
    h('span', null, left.text),
    left.known ? h('span', { class: 'import-known' }, left.known.text) : null,
    h('span', { class: 'muted small' }, t(t(KIND[left.kind]))))));
}

// Fills the list with the result. Returns a function that gives the ticked ones in the shape the import needs.
// mine: the own wishes as they were before the first try to add.
export function showAi(list, result, prepared, update, mine = []) {
  const mark = () => markKnown(result.items, mine, { leftovers: result.leftovers });
  const draw = () => {
    const refresh = () => { mark(); draw(); update(); };
    const again = () => { mark(); made.forEach(({ sync }) => sync()); };
    const made = result.items.map((_, i) => wishRow(result, i, prepared, update, refresh, again));
    const rows = made.map(({ row }) => row);
    const open = result.leftovers.filter((l) => l.kind !== 'ignored');
    const put = result.leftovers.filter((l) => l.kind === 'ignored');
    const part = (title, some) => (some.length
      ? [h('li', { class: 'import-head' }, title), ...some.map((l) => leftoverRow(l, update))] : []);
    list.replaceChildren(...rows,
      ...part(t('Keinem Wunsch zugeordnet, bitte anschauen'), open),
      ...part(t('Als Überschrift, Gruß oder Ähnliches erkannt'), put));
  };
  draw();
  return () => [...result.items.filter((i) => i.checked && !i.problem),
    ...result.leftovers.filter((l) => l.checked && l.item).map((l) => l.item)];
}
