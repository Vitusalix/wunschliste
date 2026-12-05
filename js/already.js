// The import: which entries stand on the own list already, or twice in the same text. Pure functions, all on the device.
// They only lose their tick and say why, nothing is ever left out. Only the own wishes the owner sees anyway are
// compared, never reservations. No look-behind: older iPhones cannot read it. Test: node js/already.test.mjs
import { ownWishes } from './once.js';
import { t } from './i18n.js';

// What ads and shops hang onto an address. Everything else stays: in some shops the number of the product is in there.
const ADS = /^(?:utm_.*|gclid|gclsrc|gbraid|wbraid|gad_.*|dclid|fbclid|msclkid|srsltid|ttclid|igshid|mc_cid|mc_eid)$/i;
const AMAZON = /^(?:[a-z0-9-]+\.)*(amazon\.(?:[a-z]{2,3}|com?\.[a-z]{2}))$/;
const ASIN = /\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?:[/?]|$)/i;

// Two addresses of the same page have the same key. null: no address.
function pageKey(text) {
  let url;
  try { url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`); } catch { return null; } // de-only
  if (!text || !url.hostname.includes('.')) return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
  const amazon = AMAZON.exec(host);
  const product = amazon && ASIN.exec(url.pathname);
  if (product) return `${amazon[1]}/dp/${product[1].toUpperCase()}`;
  const kept = [...url.searchParams].filter(([name]) => !ADS.test(name) && !(amazon && /^(?:ref_?|tag)$/i.test(name)))
    .map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`).sort();
  const path = (amazon ? url.pathname.replace(/\/ref=[^/]*/i, '') : url.pathname).replace(/\/+$/, '');
  const route = /^#[!/]./.test(url.hash) ? url.hash.replace(/\/+$/, '') : ''; // some shops keep the whole page in there
  return `${host}${url.port ? `:${url.port}` : ''}${path}${kept.length ? `?${kept.join('&')}` : ''}${route}`;
}

// The front page of a shop says nothing about the product: two wishes with the same one are not the same wish.
export const linkKey = (text) => { const key = pageKey(text); return key && /[/?#]/.test(key) ? key : null; };

const squeeze = (text) => String(text || '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}\p{M}+#&]+/gu, ' ').trim();
// A name of signs only ("🎁") still is a name.
export const nameKey = (text) => squeeze(text) || String(text || '').trim();

// The number of a list in front of a name: "1. Buch" is "Buch", but "1. Staffel" never is "2. Staffel".
const bareKey = (title) => nameKey(String(title || '').replace(/^\s*\d{1,3}[.)]\s*/, ''));
// Name and note together: one import writes "Kanne, 1 l", another one "Kanne" with the note "1 l".
const fullKey = ({ title, note }) => squeeze(`${title || ''} ${String(note || '').replace(/^Auch: \S+/gm, '')}`);

// The further links of an entry, as the import writes them into the note.
const alsoKeys = (note) => (String(note || '').match(/^Auch: \S+/gm) || []).map((line) => linkKey(line.slice(6))).filter(Boolean);

const push = (map, key, value) => { if (key) map.set(key, [...(map.get(key) || []), value]); };
function makeIndex() {
  const links = new Map();
  const names = new Map();
  const bares = new Map();
  const fulls = new Map();
  return {
    put(item) {
      const entry = { item, key: linkKey(item.url), page: pageKey(item.url), name: nameKey(item.title), note: nameKey(item.note) };
      push(links, entry.key, entry);
      for (const key of alsoKeys(item.note)) if (key !== entry.key) push(links, key, entry);
      push(names, entry.name, entry);
      if (bareKey(item.title) !== entry.name) push(bares, bareKey(item.title), entry);
      if (entry.name) push(fulls, fullKey(item), entry);
    },
    // same: the same wish. Otherwise only worth a hint: 'other' link, 'part' of the links, other 'note'.
    find(item, inText) {
      const key = linkKey(item.url);
      const page = pageKey(item.url);
      const name = nameKey(item.title);
      const note = nameKey(item.note);
      // One link that stands in the text once, for two things ("pillow and blanket", "in red and blue").
      const oneLine = (other) => (other.name !== name || other.note !== note)
        && (item.links || []).some((id) => (other.item.links || []).includes(id));
      const byLink = (links.get(key) || []).filter((e) => !oneLine(e));
      if (key && byLink.length) return { kind: 'same', item: (byLink.find((e) => e.name === name) || byLink[0]).item };
      const bare = bareKey(item.title);
      const alike = (name && fulls.get(fullKey(item))) || [];
      const named = [...alike, ...(names.get(name) || []), ...(bares.get(name) || []), ...((bare !== name && names.get(bare)) || [])];
      const free = named.filter((e) => !page || !e.page || e.page === page);
      // Two lines of one text with the same name and different notes ("rot", "blau") are two things somebody wants.
      const twin = free.find((e) => !inText || !note || !e.note || e.note === note || alike.includes(e));
      if (twin) return { kind: 'same', item: twin.item };
      const part = alsoKeys(item.note).flatMap((k) => links.get(k) || []).find((e) => !oneLine(e));
      if (part) return { kind: 'part', item: part.item };
      if (named.length) return { kind: free.length ? 'note' : 'other', item: named[0].item };
      return null;
    },
  };
}

const TEXT = {
  list: {
    same: (name) => t('Steht schon auf deiner Liste: {name}', { name }),
    other: (name) => t('Auf deiner Liste steht {name} mit einem anderen Link.', { name }),
    part: (name) => t('Einer der Links steht schon auf deiner Liste: {name}', { name }),
  },
  text: {
    same: (name) => t('Doppelt, steht weiter oben schon: {name}', { name }),
    other: (name) => t('Heißt wie {name} weiter oben, hat aber einen anderen Link.', { name }),
    part: (name) => t('Einer der Links steht weiter oben schon bei {name}.', { name }),
    note: (name) => t('Heißt wie {name} weiter oben, hat aber eine andere Notiz.', { name }),
  },
};

// mine: the own visible wishes. Sets on every entry `known`: null or { same, where, text }.
// first: takes the tick off what is there already (`off`). Later, after a change by hand, only the words follow; a tick
// comes back when the reason is gone, but none is ever taken off a second time.
export function markKnown(items, mine, { first = false, leftovers = [] } = {}) {
  const list = makeIndex();
  const text = makeIndex();
  for (const wish of mine) list.put(wish);
  const look = (item) => {
    const a = list.find(item, false);
    const b = text.find(item, true);
    const [hit, where] = a?.kind === 'same' || !b || (a && b.kind !== 'same') ? [a, 'list'] : [b, 'text'];
    const name = hit && (hit.item.title ? t('„{w}“', { w: hit.item.title }) : t('der gleiche Link'));
    return hit ? { same: hit.kind === 'same', where, text: TEXT[where][hit.kind](name) } : null;
  };
  for (const item of items) {
    if (first) item.ready = Boolean(item.checked);
    item.known = look(item);
    const same = Boolean(item.known?.same);
    if (first && same && item.checked) Object.assign(item, { checked: false, off: true });
    if (!first && !same && item.off) Object.assign(item, { checked: !item.problem, off: false });
    // What does not come along itself (ticked off, a heading, known already) must not take the tick off a later one.
    if (item.ready && !item.off) text.put(item);
  }
  for (const left of leftovers) left.known = left.item ? look(left.item) : null;
  return items;
}

// "2 schon auf deiner Liste und 1 doppelt (ohne Haken)", or '' if there is nothing to say.
export function knownSummary(items) {
  const count = (where) => items.filter((i) => i.off && i.known?.where === where).length;
  const [list, text] = [count('list'), count('text')];
  if (list && text) return t('{list} schon auf deiner Liste und {text} doppelt (ohne Haken)', { list, text });
  if (list) return t('{n} schon auf deiner Liste (ohne Haken)', { n: list });
  return text ? t('{n} doppelt (ohne Haken)', { n: text }) : '';
}

export { ownWishes };
