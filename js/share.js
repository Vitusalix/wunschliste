// What somebody shares to the app (Android "Teilen -> Wunschliste"): one wish, or a whole list for the import.
// Nothing of it may get lost. No look-behind: older iPhones cannot read it. Test: node js/share.test.mjs
import { LIMITS, splitName } from './importlist.js';

export const SHARE_KEYS = ['share_url', 'share_text', 'share_title'];
// Names of notes, not of things: then the text of the note is the better name.
const NOTE_NAME = /wunsch|liste|zettel|weihnacht|geburtstag|notiz/i;

const tidy = (text) => text.replace(/\s+/g, ' ').replace(/^[\s:;,–—-]+|[\s:;,–—-]+$/g, '').trim();
const words = (text) => String(text).toLowerCase().split(/\s+/)
  .map((word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).filter(Boolean);

// Does the first text hold the second one, word by word and in order? "Teekanne" does not hold "Tee".
function holds(big, small) {
  const all = words(big);
  const part = words(small);
  if (!part.length) return String(big).includes(String(small).trim());
  return all.some((_, i) => part.every((word, k) => all[i + k] === word));
}

// Parts that say the same only count once: shops send the name as title and again inside the text.
function parts({ title = '', text = '', url = '' }) {
  const all = [title, text, url].map((part) => String(part || '').replace(/\r\n?/g, '\n').trim()).filter(Boolean);
  return all.filter((part, i) => !all.some((other, k) => k !== i && holds(other, part)
    && (words(other).length > words(part).length || k < i)));
}

function linksOf(line, findUrl) {
  const urls = [];
  let rest = line;
  for (let found = findUrl(rest); found && urls.length < 50; found = findUrl(rest)) {
    const bare = found.replace(/^https?:\/\//i, '');
    const at = rest.includes(found) ? found : bare;
    if (!rest.includes(at)) break;
    urls.push(found);
    rest = rest.replace(at, () => ' ');
  }
  return { urls, rest };
}

// null: nothing shared. { list }: open the import with this text. { title }: one wish without a link.
// { url, title, note, shared }: one wish; shared are its pieces, the name is only a suggestion until the shop has one.
export function readShare(given, findUrl) {
  const kept = parts(given);
  const whole = kept.join('\n');
  const lines = whole.split('\n').map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return null;
  const links = [...new Set(lines.flatMap((line) => linksOf(line, findUrl).urls))];
  const body = String(given.text || '').split(/\r\n?|\n/).filter((line) => line.trim());
  if (body.length > 1 || links.length > 1) return { list: whole };

  const piece = (part, page) => ({ text: tidy(linksOf(String(part || ''), findUrl).rest), page });
  const pieces = [piece(given.title, true), piece(given.text, false), piece(given.url, false)].filter(({ text }) => text
    && kept.some((part) => tidy(linksOf(part, findUrl).rest) === text))
    .filter(({ text }, i, all) => all.findIndex((other) => other.text === text) === i);
  if (!links.length) return pieces.length === 1 && pieces[0].text.length <= 120 ? { title: pieces[0].text } : { list: whole };

  const main = pieces.length > 1 && pieces[0].page && NOTE_NAME.test(pieces[0].text) ? pieces[1] : pieces[0];
  const { title, note: rest } = splitName(main ? main.text : '');
  const note = [rest, ...pieces.filter((p) => p !== main).map((p) => p.text)].filter(Boolean).join('\n');
  if (note.length > LIMITS.note) return { list: whole };
  return { url: links[0], title, note, shared: pieces };
}

// The shop knows the name now: the shared text goes into the note instead of getting lost. A page title the shop's name
// is part of says nothing new; a text somebody wrote always stays unless the name says all of it.
// null: it does not fit, then the shared name has to stay.
export function noteAfterShop(shared, shopName, noteNow, noteStart) {
  const shop = words(shopName);
  const said = (text) => words(text).every((word) => shop.includes(word));
  const kept = shared.filter(({ text, page }) => !said(text)
    && !(page && shop.length && shop.every((word) => words(text).includes(word)))).map(({ text }) => text);
  const base = noteNow === noteStart ? '' : noteNow;
  const next = [base, ...kept.filter((text) => !holds(base, text))].filter(Boolean).join('\n');
  return next.length <= LIMITS.note ? next : null;
}
