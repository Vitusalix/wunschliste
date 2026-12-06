// Translations of what people write (wishes, gift ideas, chat), without network so that it can be tested:
// node js/trtext.test.mjs. The asking is in js/translate.js, the function in supabase/functions/translate/.
// A row keeps its translation next to the text, in the column tr (migration 018), so the same rules apply to both:
//   tr = { title: { lang: 'de', en: 'Glass teapot' }, note: { lang: 'none' } }   (null: not translated yet)
// lang is the language the text is written in ('de', 'en', 'other', 'none'); only the other languages are kept.
// No look-behind in here (older iPhones).
import { personal } from './ownlink.js';

export const LANGS = ['de', 'en'];
// The same numbers as LIMITS in supabase/functions/translate/request.ts.
export const TR_LIMITS = { count: 40, text: 2000, chars: 6000 };
const KINDS = ['de', 'en', 'other', 'none'];
const URLS = /(?:https?:\/\/|www\.)\S+/gi;
const SLOT = /\[Link (\d+)\]/g;

// The language a person reads: what they chose, else German (the start value of persons.lang).
export const langOf = (person) => (person?.lang === 'en' ? 'en' : 'de');

// What to send for one row: fields { title: '…', note: '…' } -> texts [{ id: 'k.title', text }] with links as
// "[Link 1]". Empty fields and fields with a personal link or code are left out (those are never saved anyway).
export function prepareRow(key, fields) {
  const texts = [];
  const links = {};
  for (const [field, value] of Object.entries(fields)) {
    if (typeof value !== 'string' || !value.trim() || personal(value)) continue;
    const found = [];
    const text = value.replace(URLS, (url) => { found.push(url); return `[Link ${found.length}]`; });
    if (!text.replace(SLOT, '').trim() || text.length > TR_LIMITS.text) continue;
    const id = `${key}.${field}`;
    texts.push({ id, text });
    links[id] = found;
  }
  return { texts, links };
}

// Rows in pieces that the function takes in one request.
export function chunks(texts) {
  const out = [];
  let piece = [];
  let chars = 0;
  for (const text of texts) {
    if (piece.length && (piece.length >= TR_LIMITS.count || chars + text.text.length > TR_LIMITS.chars)) {
      out.push(piece);
      piece = [];
      chars = 0;
    }
    piece.push(text);
    chars += text.text.length;
  }
  if (piece.length) out.push(piece);
  return out;
}

// "[Link 2]" back to its address. A translation that lost, added or doubled a link is not used.
function withLinks(text, found) {
  const slots = [...text.matchAll(SLOT)].map((m) => Number(m[1]));
  const same = slots.length === found.length && found.every((_, i) => slots.includes(i + 1));
  if (!same) return null;
  return text.replace(SLOT, (_, n) => found[Number(n) - 1]);
}

// The answer of the function for one row -> tr for that row. Fields that were sent but got no usable answer are left
// out; fields that were not sent (empty, personal) count as 'none'. Fields given in `fields` only.
// "Ja" and "Ja." or "ja!" say the same: the function sometimes adds a full stop or guesses another language for a short
// word. Such a "translation" is no translation: no switch to "Original" for it.
const bare = (text) => String(text ?? '').toLowerCase().replace(/[\p{P}\p{S}\s]/gu, '');
export const sameText = (a, b) => bare(a) === bare(b);

export function rowTr(key, fields, prepared, answers) {
  const tr = {};
  for (const [field, value] of Object.entries(fields)) {
    if (typeof value !== 'string' || !value.trim()) continue;
    const id = `${key}.${field}`;
    if (!prepared.links[id]) { tr[field] = { lang: 'none' }; continue; }
    const answer = answers?.[id];
    if (!answer || !KINDS.includes(answer.lang)) continue;
    const one = { lang: answer.lang };
    for (const lang of LANGS) {
      const text = typeof answer[lang] === 'string' ? withLinks(answer[lang], prepared.links[id]) : null;
      // A "translation" that is the text itself (brands, model numbers) is not kept: nothing to switch to.
      if (text && !sameText(text, value) && lang !== answer.lang && answer.lang !== 'none') one[lang] = text;
    }
    tr[field] = one;
  }
  return Object.keys(tr).length ? tr : null;
}

// What a reader sees of one field: the translation into their language if there is one, else the text itself.
export function shown(row, field, lang) {
  const text = row?.[field] ?? '';
  const t = row?.tr?.[field];
  if (!text || !t || typeof t !== 'object' || t.lang === lang || typeof t[lang] !== 'string' || !t[lang]) return { text, translated: false };
  if (sameText(t[lang], text)) return { text, translated: false }; // also for rows saved before this rule
  return { text: t[lang], translated: true, original: text };
}

// Is something of the row still untranslated? For catching up on texts written before (or when the function failed).
export function missing(row, fields) {
  return fields.some((field) => typeof row?.[field] === 'string' && row[field].trim() && !row?.tr?.[field]);
}

// A row as a reader sees it: the fields in their language where a translation exists, the texts as written in
// `original` (shown again when keep is true). tr_shown says what is on screen ('translation' or 'original'); a row
// without any translation comes back unchanged.
export function localize(row, fields, lang, keep = false) {
  const original = {};
  const out = { ...row };
  for (const field of fields) {
    const view = shown(row, field, lang);
    if (!view.translated) continue;
    original[field] = view.original;
    if (!keep) out[field] = view.text;
  }
  if (!Object.keys(original).length) return row;
  out.tr_original = original;
  out.tr_shown = keep ? 'original' : 'translation';
  return out;
}
