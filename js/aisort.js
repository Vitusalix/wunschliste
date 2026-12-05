// "Mit KI sortieren": prepares a pasted list for the model and checks what comes back. Pure functions, no network.
// The rules hold whatever the model answers: a link is only ever one of the links of the text, words, sizes and
// prices that are not in the text are reported, and every line ends up somewhere: in a wish, or as a leftover that is
// shown. No look-behind: older iPhones cannot read it. Test: node js/aisort.test.mjs
import { extractPrice } from './importprice.js';
import { formatPrice } from './price.js';
import { LIMITS, readList, splitName } from './importlist.js';
import { linkKey, markKnown } from './already.js';
import { t } from './i18n.js';

// The edge function (supabase/functions/sort-list/request.ts) refuses more than this, too.
export const AI_LIMITS = { chars: 6000, lines: 150 };

const INVISIBLE = /[​‎‏⁠﻿]/g;
const PLACEHOLDER = /\[Link \d+(?:: [^\]]*)?\]/gi;
const SIZES = new Set(['xxs', 'xs', 's', 'm', 'l', 'xl', 'xxl', 'xxxl']);

// de-only-start: these words are compared with the words of a pasted list
// Small words that may vanish without being a loss. Folded like every word that is compared (no umlauts).
// Not in here: nicht, kein, ohne, nur and counts. Losing or inventing one of those turns a wish around.
const SMALL = new Set(('ich du er sie es wir ihr mir mich dir dich uns euch ihm ihn sein seine seinen seiner mein meine meinen '
  + 'meiner dein deine deinen unser unsere ihre ihren der die das den dem des ein eine einen einem einer eines '
  + 'und oder aber auch noch schon so wie was wer wo wenn dann da hier dort hin her mal bitte danke vielleicht '
  + 'evtl eventuell gern gerne am liebsten lieber besser wunsch wunsche wunschen wunschliste wunschzettel liste hatte '
  + 'hatten habe haben hat mochte mochten will wollen wurde wurden ware waren ist sind bin war gibt gabs geben kann '
  + 'konnte konnten in im an auf aus bei mit nach von vom zu zum zur fur um bis ab ca circa etwa ungefahr so ein '
  + 'the a an and or of for in on to with my me i you it is please would like some any from this that one also else '
  + 'beide beides beiden alle alles was irgendwas etwas furs ins ans total uber freuen freue ausserdem budget about '
  + 'etc usw z b zb bzw ok okay hallo hi hey lg liebe liebes grusse gruss euro eur preis kostet kosten kostenpunkt link '
  + 'links www https http de com').split(/\s+/));
// de-only-end

export const fold = (text) => String(text || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ß/g, 'ss');
export const tokens = (text) => fold(text).match(/[\p{L}\p{N}]+/gu) || [];
const counts = (text) => tokens(text).filter((t) => t.length > 1 || SIZES.has(t) || /\d/.test(t));
const exact = (token) => /\d/.test(token) || SIZES.has(token);

// The word as it was written, for showing it: "grosse" was "Größe".
const written = (token, text) => (text.match(/[\p{L}\p{N}]+/gu) || []).find((word) => fold(word) === token) || token;

// "grüne" counts as "grün", "Decken" as "Decke"; numbers and sizes have to match exactly.
function same(a, b) {
  if (a === b) return true;
  if (exact(a) || exact(b)) return false;
  const short = Math.min(a.length, b.length);
  let common = 0;
  while (common < short && a[common] === b[common]) common += 1;
  return common >= 4 && Math.abs(a.length - b.length) <= 3 && common >= short - 2;
}
const within = (token, list) => list.some((other) => same(token, other));

function unwrapGoogle(url) {
  try {
    const parsed = new URL(url);
    if (/(^|\.)google\.[a-z.]+$/.test(parsed.hostname) && parsed.pathname === '/url') return parsed.searchParams.get('q') || url;
  } catch { /* keep as is */ }
  return url;
}
const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return 'link'; } };

// A line of boxes, dividers and bullets without a word ("- [ ]", "---", "☐") counts as an empty line.
const BOXES = /\[[\s_x✓✔]{0,3}\]/gi;
const SIGNS = /[\s\-–—_*=~.·•:;,|+#>☐□▢◻⬜☑☒✅✓✔○●▪◦]|\p{M}/gu;
const blank = (line) => !line.replace(BOXES, '').replace(SIGNS, '');

// Lines of text -> numbered lines in which every link is "[Link 3: shop.de]", plus the links themselves.
// The addresses never leave the device; the model only ever names their numbers.
export function prepare(rawLines, findUrl) {
  const links = [];
  const lines = [];
  const raw = [];
  for (const source of rawLines) {
    const clean = String(source).replace(INVISIBLE, '').trim();
    let line = clean.replace(/\[([^\][]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1 $2').replace(/<(https?:\/\/[^<>\s]+)>/g, '$1');
    if (blank(line)) line = '';
    if (!line && (!lines.length || !lines[lines.length - 1])) continue; // at most one empty line in a row
    for (let turn = 0, found = findUrl(line); found && turn < 200; turn += 1, found = findUrl(line)) {
      const bare = found.replace(/^https?:\/\//i, '');
      const at = line.includes(found) ? found : bare;
      if (!line.includes(at)) break;
      const url = unwrapGoogle(found);
      links.push({ url, host: hostOf(url), line: lines.length });
      const label = `[Link ${links.length}: ${hostOf(url)}]`;
      line = line.replace(at, () => label);
    }
    lines.push(line);
    raw.push(line ? clean : '');
  }
  while (lines.length && !lines[lines.length - 1]) { lines.pop(); raw.pop(); }
  const chars = lines.reduce((sum, line) => sum + line.length + 1, 0);
  const tooLong = lines.length > AI_LIMITS.lines ? 'lines' : (chars > AI_LIMITS.chars ? 'chars' : null);
  return { lines, raw, links, tooLong, find: findUrl };
}

const numbersIn = (text) => (text.match(/\d+(?:[.,]\d+)*/g) || []);
function priceOf(wanted, sources) {
  if (!wanted) return { price: null };
  const text = String(wanted).trim();
  const read = extractPrice(text).price || formatPrice(text) || text;
  if (read.length > 30) return { price: null, invented: text };
  const known = sources.some((line) => extractPrice(line.replace(PLACEHOLDER, ' ')).price === read);
  const digits = numbersIn(read);
  const all = new Set(sources.flatMap((line) => numbersIn(line.replace(PLACEHOLDER, ' '))));
  if (known || (digits.length && digits.every((d) => all.has(d)))) return { price: read };
  return { price: null, invented: text };
}

function tooBig(value, limit) { return value && value.length > limit ? value.length - limit : 0; }
export function problemOf(item) {
  const note = tooBig(item.note, LIMITS.note);
  if (note) return t('Die Notiz ist {n} Zeichen zu lang. Bitte kürze sie.', { n: note });
  if (tooBig(item.url, LIMITS.url)) return t('Der Link ist zu lang zum Speichern. Bitte nimm einen kürzeren.');
  return null;
}

const strip = (text) => String(text || '').replace(PLACEHOLDER, ' ').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim();

// answer: { wishes: [{ title, links, price, note, lines, done }], ignored: [line] }, line numbers count from 1.
// mine: the own wishes on the list, only compared on the device (js/already.js).
// -> { items, leftovers }. Throws if the answer has no usable shape at all.
export function checkAnswer(answer, prepared, mine = []) {
  if (!answer || !Array.isArray(answer.wishes)) throw new Error('bad answer');
  const { lines, links } = prepared;
  const usable = (n) => Number.isInteger(n) && n >= 1 && n <= lines.length && lines[n - 1] !== '';
  const all = lines.flatMap((line) => counts(strip(line)));
  const claimed = new Set();
  const items = [];

  for (const wish of answer.wishes.slice(0, 200)) {
    const at = new Set([...(Array.isArray(wish?.lines) ? wish.lines : [])].filter(usable).map((n) => n - 1));
    const ids = [...new Set((Array.isArray(wish?.links) ? wish.links : [])
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= links.length))];
    for (const id of ids) at.add(links[id - 1].line);
    const text = [...at].sort((a, b) => a - b);
    const cited = text.map((n) => strip(lines[n])).filter(Boolean);
    const sourceLines = text.map((n) => lines[n]);

    let { title, note } = { title: strip(wish?.title).replace(/\s+/g, ' '), note: strip(wish?.note) };
    if (title.length > LIMITS.title) {
      const cut = splitName(title);
      title = cut.title;
      note = [cut.note, note].filter(Boolean).join('\n');
    }
    if (!title && !ids.length) title = (cited[0] || '').slice(0, LIMITS.title);
    if (!title && !ids.length) continue; // nothing to show: its lines stay unclaimed and come back as leftovers

    const hints = [];
    const made = (value) => counts(strip(value)).filter((t) => !SMALL.has(t) && !within(t, all));
    const invented = [...new Set([...made(title), ...made(note)])];
    if (invented.length) hints.push(t('{words} steht nicht in deinem Text. Bitte prüfen.', {
      words: invented.map((w) => t('„{w}“', { w: written(w, `${title} ${note}`) })).join(', ') }));

    const { price, invented: noPrice } = priceOf(wish?.price, sourceLines);
    if (noPrice) hints.push(t('Preis „{price}“ steht nicht in deinem Text und wurde weggelassen.', { price: noPrice }));
    const url = ids.length ? links[ids[0] - 1].url : null;
    const extra = ids.slice(1).map((id) => `Auch: ${links[id - 1].url}`); // de-only: stored in the note, read by js/already.js
    const item = { title, url, price, note: [note, ...extra].filter(Boolean).join('\n'), lines: text, links: ids,
      done: Boolean(wish?.done), invented, forgot: !wish?.price };
    item.problem = problemOf(item);
    item.hints = hints;
    for (const n of text) claimed.add(n);
    items.push(item);
  }

  items.sort((a, b) => (a.lines[0] ?? Infinity) - (b.lines[0] ?? Infinity));
  fillPrices(items, lines);
  markDuplicates(items);
  nameFromLinks(items);
  for (const item of items) {
    [item.lost, item.lostLines] = lostWords(item, items, lines);
    item.why = item.done ? t('schon abgehakt') : (item.fromLink ? t('Name aus dem Link ergänzt') : '');
    item.checked = !item.done && !item.problem && !item.invented.length && Boolean(item.lines.length);
    if (!item.lines.length) item.hints.push(t('Steht so nicht in deinem Text. Bitte prüfen.'));
  }
  const leftovers = leftoversOf(answer, items, prepared, claimed, usable);
  markKnown(items, mine, { first: true, leftovers });
  return { items, leftovers };
}

// A price the model forgot: only if the wish's lines hold exactly one and no other wish shares that line.
function fillPrices(items, lines) {
  for (const item of items.filter((i) => i.forgot && !i.price)) {
    const found = item.lines.filter((n) => items.every((i) => i === item || !i.lines.includes(n)))
      .map((n) => extractPrice(strip(lines[n]))).filter((p) => p.price);
    if (found.length === 1 && !extractPrice(found[0].rest).price) item.price = found[0].price;
  }
}

// Only for the names: what is the same wish twice must not get a name of its own from its link.
function markDuplicates(items) {
  const seen = new Map();
  for (const item of items) {
    const link = linkKey(item.url);
    const key = `${fold(item.title)}|${link || ''}|${link ? '' : fold(item.note)}`;
    if (item.title && seen.has(key)) item.double = true;
    seen.set(key, true);
  }
}

// Two wishes with the same name (a heading above two bare links, say): the readable words of the address go behind the
// name of each, only then can they be told apart. It stays on the device, and can be changed in the preview.
export function slugWords(url, name) {
  let parts;
  try { parts = new URL(url).pathname.split('/').map((part) => decodeURIComponent(part)); } catch { return ''; }
  const have = new Set(tokens(name));
  const readable = (part) => part.replace(/\.\w{2,5}$/, '').split(/[-_+\s.,]+/)
    .filter((word) => (/^\p{L}{2,}$/u.test(word) || /^\d{1,4}$/.test(word)) && !have.has(fold(word)));
  const best = parts.map(readable).sort((a, b) => b.length - a.length)[0] || [];
  if (best.filter((word) => /\p{L}{3}/u.test(word)).length < 2) return '';
  return [...new Set(best)].join(' ');
}

const NAME_MAX = 60;
function nameFromLinks(items) {
  const groups = new Map();
  for (const item of items.filter((i) => i.title && !i.double)) {
    const key = fold(item.title);
    groups.set(key, [...(groups.get(key) || []), item]);
  }
  for (const group of [...groups.values()].filter((g) => g.length > 1)) {
    for (const item of group) {
      const words = item.url ? slugWords(item.url, item.title).split(' ').filter(Boolean) : [];
      while (words.length && `${item.title}: ${words.join(' ')}`.length > NAME_MAX) words.pop();
      if (!words.length) continue;
      item.named = `${item.title}: ${words.join(' ')}`;
    }
    const names = group.map((i) => i.named || i.title);
    group.forEach((item, i) => {
      if (item.named && names.indexOf(item.named) === i) { item.title = item.named; item.fromLink = true; }
    });
  }
}

// What somebody reworded by hand no longer misses anything; what of the other one is missing stays visible.
function lostOf(...parts) {
  const open = parts.filter((i) => !i.edited);
  return { lost: [...new Set(open.flatMap((i) => i.lost))], lostLines: [...new Set(open.flatMap((i) => i.lostLines))] };
}

// Two entries that are variants of one thing: the second one goes into the first. Nothing of it gets lost.
export function mergeItems(items, index) {
  const keep = items[index - 1];
  const add = items[index];
  if (!keep || !add) return items;
  const name = keep.title && add.title && fold(add.title) !== fold(keep.title) ? `Oder: ${add.title}` : ''; // de-only: written into the note
  const price = keep.price && add.price && add.price !== keep.price ? add.price : '';
  const other = name ? [name, price && `(${price})`].filter(Boolean).join(' ') : (price && `Oder: ${price}`); // de-only: written into the note
  const extra = add.url && keep.url && add.url !== keep.url ? `Auch: ${add.url}` : ''; // de-only: written into the note
  const lines = [keep.note, other, add.note, extra]
    .flatMap((text) => String(text || '').split('\n')).filter(Boolean);
  const merged = { ...keep, title: keep.title || add.title, url: keep.url || add.url, price: keep.price || add.price,
    note: [...new Set(lines)].join('\n'), lines: [...new Set([...keep.lines, ...add.lines])].sort((a, b) => a - b),
    links: [...new Set([...keep.links, ...add.links])], invented: [...keep.invented, ...add.invented],
    hints: [...new Set([...keep.hints, ...add.hints])],
    done: keep.done && add.done, double: false, why: '', ready: Boolean(keep.ready || add.ready),
    edited: false, ...lostOf(keep, add),
    checked: (keep.checked || add.checked) && ![keep, add].some((i) => i.invented.length && !i.edited) };
  merged.problem = problemOf(merged);
  merged.off = Boolean(keep.off && add.off);
  if (merged.problem) merged.checked = false;
  return [...items.slice(0, index - 1), merged, ...items.slice(index + 1)];
}

// Words of a wish's lines that show up nowhere in it: its lines may be more than its own (comments for several).
// A line for several wishes reports only once, a heading ("## Garten", "Bücher:") and a number in front of it never.
const HEAD = /^#|:$/;
const COUNT = /^\s*\d{1,3}[.)]\s*/;
function lostWords(item, items, lines) {
  const mine = counts([item.title, item.note, item.price || ''].join(' '));
  const lost = [];
  const from = [];
  for (const n of item.lines) {
    const line = strip(lines[n]).replace(COUNT, '');
    if (HEAD.test(line)) continue;
    if (items.find((i) => i.lines.includes(n)) !== item) continue;
    const price = extractPrice(line);
    const words = counts(price.price && items.some((i) => i.lines.includes(n) && i.price === price.price) ? price.rest : line);
    const shared = items.filter((i) => i !== item && i.lines.includes(n));
    const theirs = shared.flatMap((i) => counts([i.title, i.note, i.price || ''].join(' ')));
    const gone = words.filter((t) => !SMALL.has(t) && !within(t, mine) && !within(t, theirs)).map((t) => written(t, line));
    if (gone.length) from.push(n);
    lost.push(...gone);
  }
  return [[...new Set(lost)], from];
}

// What nobody claimed: lines the model ignored or forgot, and links it did not give to any wish.
function leftoversOf(answer, items, { lines, links, raw, find }, claimed, usable) {
  const said = new Set((Array.isArray(answer.ignored) ? answer.ignored : []).filter(usable).map((n) => n - 1));
  const used = new Set(items.flatMap((i) => i.links));
  const out = [];
  lines.forEach((line, n) => {
    if (!line || claimed.has(n)) return;
    const own = readList([raw[n]], find);
    out.push({ kind: said.has(n) ? 'ignored' : 'unassigned', line: n, text: raw[n], item: own[0] || null, checked: false });
  });
  links.forEach((link, i) => {
    if (used.has(i + 1) || !claimed.has(link.line)) return; // a whole unclaimed line already carries its link
    out.push({ kind: 'link', line: link.line, text: link.url, item: { title: '', url: link.url, price: null, note: '' }, checked: false });
  });
  return out.sort((a, b) => a.line - b.line);
}

// "In die Notiz": what got lost from this wish's lines, taken over word for word.
export function withLost(item, prepared) {
  const extra = item.lostLines.map((n) => strip(prepared.lines[n])).filter(Boolean);
  const note = [item.note, ...extra.filter((text) => !item.note.includes(text))].filter(Boolean).join('\n');
  return { ...item, note, lost: [], lostLines: [] };
}
