// Reads a pasted list: lines -> [{ title, url, price, note, checked, why, problem }].
// Nothing of a line may get lost: what does not fit into the name goes into the note, what fits nowhere is reported.
// No look-behind: older iPhones cannot read it. Test: node js/importlist.test.mjs
import { extractPrice, tidyTitle } from './importprice.js';
import { t } from './i18n.js';

export const LIMITS = { title: 120, note: 1000, url: 2000 }; // what the database keeps
const LONG = 60; // names longer than this hand their extras over to the note

const SIGN = /^[-–—•*·▪●○◦+✓✔]+\s+/;
const COUNT = /^(?:\d{1,3}[.)]|[a-z]\)|[a-z]\.(?!\s*[a-z]\.))\s+/i; // "1." or "a)", but not "z. B."
const OPEN = /^(?:\[[\s_]?\]|[☐□▢◻⬜])️?\s*/;
const DONE = /^(?:\[\s?[x✓✔]\s?\]|[☑☒✅])️?\s*/iu;
const BOX_LEAD = /^(?:[-–—•*·▪●○◦+]+|\d{1,3}[.)]|[a-z][.)])\s*(?=\[[\s_x✓✔]{0,3}\]|[☐□▢◻⬜☑☒✅])/iu;
// Lines like "Meine Wunschliste 2026" or "Bücher:" are probably headings, not wishes.
const HEADING = /wunsch\s*liste|wunschzettel|^weihnachten\b|:$/i;
const NOTE = /^(?:notiz|anmerkung|hinweis|note)\s*:\s*(?=\S)/i;
const NOTHING = /^[\s\-–—_*=~.·•:;,|+#]*$/;

function unwrapGoogle(url) {
  try {
    const parsed = new URL(url);
    if (/(^|\.)google\.[a-z.]+$/.test(parsed.hostname) && parsed.pathname === '/url') return parsed.searchParams.get('q') || url;
  } catch { /* keep as is */ }
  return url;
}

// "Schuhe (Größe 39)" -> the part in brackets at the very end, if the name before it makes sense on its own.
function endBracket(text) {
  if (!text.endsWith(')')) return null;
  let depth = 0;
  for (let i = text.length - 1; i > 0; i -= 1) {
    if (text[i] === ')') depth += 1;
    if (text[i] === '(') depth -= 1;
    if (depth === 0) return i >= 3 ? { head: text.slice(0, i), tail: text.slice(i + 1, -1) } : null;
  }
  return null;
}

// The last comma, semicolon or dash outside of brackets that still leaves a short name in front of it.
function lastStop(text) {
  let depth = 0;
  let found = null;
  for (let i = 0; i < Math.min(text.length, LONG + 1); i += 1) {
    if (text[i] === '(') depth += 1;
    if (text[i] === ')') depth -= 1;
    const stop = /^(?:[,;]\s+|\s+[–—-]\s+)/.exec(text.slice(i));
    if (depth === 0 && i >= 3 && stop) found = { head: text.slice(0, i), tail: text.slice(i + stop[0].length) };
  }
  return found;
}

// A long name -> a short one plus the rest for the note.
export function splitName(text) {
  if (text.length <= LONG) return { title: text, note: '' };
  const bracket = endBracket(text);
  const part = bracket && tidyTitle(bracket.head).length <= LONG ? bracket : lastStop(text);
  if (part && tidyTitle(part.head)) return { title: tidyTitle(part.head), note: part.tail.trim() };
  if (text.length <= LIMITS.title) return { title: text, note: '' };
  const space = text.lastIndexOf(' ', LIMITS.title - 2);
  return { title: `${text.slice(0, space > LONG ? space : LIMITS.title - 1)}…`, note: text };
}

// Takes every link out of a line: { urls, text }.
function takeUrls(line, findUrl) {
  const urls = [];
  let text = line;
  for (let found = findUrl(text); found && urls.length < 20; found = findUrl(text)) {
    const bare = found.replace(/^https?:\/\//i, '');
    const at = text.includes(found) ? found : bare;
    if (!text.includes(at)) break;
    text = text.replace(at, ' ');
    urls.push(unwrapGoogle(found));
  }
  return { urls, text };
}

function problemOf(item) {
  const over = (value, limit) => (value && value.length > limit ? value.length - limit : 0);
  const note = over(item.note, LIMITS.note);
  if (note) return t('Der Text ist {n} Zeichen zu lang für die Notiz. Bitte kürze die Zeile oben oder teile sie auf.', { n: note });
  if (over(item.url, LIMITS.url)) return t('Der Link ist zu lang zum Speichern. Bitte nimm einen kürzeren.');
  return null;
}

export function readList(lines, findUrl) {
  const clean = lines.map((raw) => raw.replace(/[​‎‏⁠﻿]/g, '').trim()
    .replace(/\[([^\][]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1 $2').replace(/<(https?:\/\/[^<>\s]+)>/g, '$1'));
  const boxOf = (line) => {
    const rest = line.replace(BOX_LEAD, '');
    if (OPEN.test(rest)) return { box: 'open', rest: rest.replace(OPEN, '') };
    if (DONE.test(rest)) return { box: 'done', rest: rest.replace(DONE, '') };
    return null;
  };
  const hasBoxes = clean.some((line) => boxOf(line));
  const counted = clean.filter((line) => !boxOf(line) && COUNT.test(line)).length > 1; // one "3. Band" is a name

  const items = [];
  for (const line of clean) {
    const boxed = boxOf(line);
    const bulleted = Boolean(boxed) || SIGN.test(line) || (counted && COUNT.test(line));
    let rest = boxed ? boxed.rest : line.replace(SIGN, '');
    if (!boxed && rest === line && counted) rest = line.replace(COUNT, '');
    const hashes = !boxed && /^#{1,6}\s+(?=\S)/.exec(rest);
    if (hashes) rest = rest.slice(hashes[0].length);
    rest = rest.trim();

    const last = items[items.length - 1];
    if (!boxed && NOTE.test(rest) && last && !last.heading && !last.stray) {
      last.note = [last.note, rest.replace(NOTE, '').trim()].filter(Boolean).join('\n');
      continue;
    }
    const { urls, text } = takeUrls(rest, findUrl);
    const { price, rest: named } = extractPrice(text);
    const name = NOTHING.test(named) ? '' : tidyTitle(named);
    if (!name && !price && urls.length === 1 && !bulleted && last && !last.url) {
      last.url = urls[0];
      last.heading = false; // "Kuscheldecke:" with its link in the next line is a wish
      last.stray = false;
      continue;
    }
    if (!name && !urls.length && !price) continue;
    const { title, note } = splitName(name || (urls.length ? '' : rest));
    items.push({
      title,
      url: urls[0] || null,
      price: name || urls.length ? price : null,
      note: [note, ...urls.slice(1).map((url) => `Auch: ${url}`)].filter(Boolean).join('\n'), // de-only: written into the note
      done: boxed?.box === 'done',
      // Tested on the untidied line: the title has lost the ":" that marks a heading.
      heading: !boxed && !urls.length && !price && Boolean(hashes || HEADING.test(rest)),
      stray: hasBoxes && !boxed && !urls.length,
    });
  }
  return items.map((item) => {
    const problem = problemOf(item);
    return { ...item, problem, checked: !item.done && !item.heading && !item.stray && !problem,
      why: item.done ? t('schon abgehakt') : (item.stray && !item.heading ? t('ohne Kästchen') : '') };
  });
}

// Words of the pasted text that did not make it into the lines (rich text can hide some between its blocks).
export function missingLines(plain, lines) {
  const words = (text) => text.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || [];
  const have = new Set(lines.flatMap(words));
  return plain.split(/\r?\n/).map((line) => line.trim()).filter((line) => words(line).some((word) => !have.has(word)));
}
