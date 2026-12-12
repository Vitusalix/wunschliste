// Reads the app's JavaScript without running it: which German texts go through t(), tn(), tp() or mark() (they are
// the keys of the English in js/i18n/en-*.js), and which German texts were left outside (everybody would see them in German).
// Used by js/i18n.test.mjs. By itself it lists what is still to do in some files:
//   node js/i18n/scan.mjs js/views/list.js js/views/chat.js
// A German text that must stay German (sent to a German AI prompt, matched against what people type) gets the comment
// "de-only" on its line.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EN } from './en.js';

export const JS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_FILES = new Set(['aiprompt.js']); // has its own German and English prompt
const CALLS = { t: [0], tp: [0], mark: [0], tn: [1, 2] }; // which arguments are keys
const NOT_A_CALL = new Set(['function', 'const', 'let', 'var', '.']);
const REGEX_AFTER = new Set(['return', 'typeof', 'case', 'of', 'in', 'delete', 'void', 'throw', 'new', 'else', 'do', 'yield', 'await']);

// The app's own files: every .js in js/ and its folders, but not the English itself.
export function appFiles() {
  const out = [];
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'i18n') walk(full); } else if (e.name.endsWith('.js')) out.push(full);
  });
  walk(JS);
  return out.sort();
}

const ESC = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', 0: '\0' };
function unescape(s) {
  return s.replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|\r?\n|.)/g, (_, e) => {
    if (e[0] === 'u' || e[0] === 'x') return String.fromCodePoint(parseInt(e.replace(/[ux{}]/g, ''), 16));
    if (e[0] === '\n' || e[0] === '\r') return '';
    return ESC[e] ?? e;
  });
}

// Strings, templates, words and signs, with their line. Comments are left out, regular expressions kept whole.
export function tokens(src) {
  const out = [];
  const braces = []; // for each open ${ of a template: how deep the braces were
  let depth = 0;
  let line = 1;
  let i = 0;
  const prev = () => out[out.length - 1];
  const regexHere = () => {
    const p = prev();
    if (!p) return true;
    if (p.type === 'word') return REGEX_AFTER.has(p.value);
    if (p.type === 'sign') return !')]'.includes(p.value);
    return false;
  };
  // Reads a template from i (just after ` or after the } of ${…}); stops at ` or at ${.
  const template = (start, startLine, parts) => {
    let text = '';
    while (i < src.length) {
      const c = src[i];
      if (c === '\\') { text += src.slice(i, i + 2); i += 2; continue; }
      if (c === '\n') line += 1;
      if (c === '`') { i += 1; parts.push(text); return { done: true }; }
      if (c === '$' && src[i + 1] === '{') { i += 2; parts.push(text); return { done: false }; }
      text += c;
      i += 1;
    }
    parts.push(text);
    return { done: true };
  };
  let openTpl = null; // the template token whose ${…} is being read
  const tplStack = [];
  while (i < src.length) {
    const c = src[i];
    if (c === '\n') { line += 1; i += 1; continue; }
    if (/\s/.test(c)) { i += 1; continue; }
    if (c === '/' && src[i + 1] === '/') { const end = src.indexOf('\n', i); out.push({ type: 'comment', value: src.slice(i, end < 0 ? undefined : end), line }); i = end < 0 ? src.length : end; continue; }
    if (c === '/' && src[i + 1] === '*') { const end = src.indexOf('*/', i + 2); const body = src.slice(i, end + 2); line += (body.match(/\n/g) || []).length; i = end + 2; continue; }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < src.length && src[j] !== c) j += src[j] === '\\' ? 2 : 1;
      out.push({ type: 'str', value: unescape(src.slice(i + 1, j)), line });
      i = j + 1;
      continue;
    }
    if (c === '`') {
      i += 1;
      const tok = { type: 'tpl', parts: [], line, dynamic: false };
      out.push(tok);
      const { done } = template(i, line, tok.parts);
      if (!done) { tok.dynamic = true; tplStack.push(tok); braces.push(depth); depth += 1; }
      else tok.value = unescape(tok.parts.join(''));
      continue;
    }
    if (c === '}' && braces.length && braces[braces.length - 1] === depth - 1) {
      depth -= 1;
      braces.pop();
      i += 1;
      const tok = tplStack.pop();
      const { done } = template(i, line, tok.parts);
      if (!done) { tplStack.push(tok); braces.push(depth); depth += 1; } else tok.value = unescape(tok.parts.join(''));
      openTpl = null;
      continue;
    }
    if (c === '/' && regexHere()) {
      let j = i + 1;
      let inClass = false;
      while (j < src.length && (inClass || src[j] !== '/')) {
        if (src[j] === '\\') j += 1;
        else if (src[j] === '[') inClass = true;
        else if (src[j] === ']') inClass = false;
        j += 1;
      }
      j += 1;
      while (/[a-z]/.test(src[j] || '')) j += 1;
      out.push({ type: 'regex', value: src.slice(i, j), line });
      i = j;
      continue;
    }
    const word = /^[\w$]+/.exec(src.slice(i, i + 80));
    if (word) { out.push({ type: 'word', value: word[0], line }); i += word[0].length; continue; }
    if (c === '{') depth += 1;
    if (c === '}') depth -= 1;
    out.push({ type: 'sign', value: c, line });
    i += 1;
  }
  return out.filter((tok) => tok !== openTpl);
}

// The arguments of the call whose ( is at index k: lists of tokens, and the index of its ).
function args(toks, k) {
  const list = [[]];
  let level = 0;
  for (let j = k + 1; j < toks.length; j += 1) {
    const tok = toks[j];
    if (tok.type === 'sign' && '([{'.includes(tok.value)) level += 1;
    if (tok.type === 'sign' && ')]}'.includes(tok.value)) {
      if (level === 0) return { list: list.filter((a) => a.length), end: j };
      level -= 1;
    }
    if (tok.type === 'sign' && tok.value === ',' && level === 0) list.push([]);
    else list[list.length - 1].push(tok);
  }
  return { list, end: toks.length };
}

const textOf = (tok) => (tok.type === 'str' ? tok.value : tok.parts.join(''));
const GERMAN = /[äöüÄÖÜß]|\b(?:und|oder|der|die|das|den|dem|des|ist|sind|nicht|noch|nichts|schon|ein|eine|einen|einem|einer|mit|für|vom|zum|zur|bitte|du|dich|dir|dein|deine|deinen|ich|mich|mir|mein|meine|wir|uns|euch|ihr|hier|jetzt|alle|alles|wer|wie|wann|kein|keine|neu|neue|neuen|gerade|eben|heute|gestern|morgen|vor|bis|nach|auch|nur|mehr|sich|sie|wird|werden|kann|hat|haben|auf|aus|bei|gespeichert|gelöscht)\b/i;
// Nouns and verbs only with a capital letter: "name" or "liste" may be code.
const GERMAN_CAP = /\b(?:Uhr|Min|Tage|Tag|Wunsch|Liste|Speichern|Abbrechen|Schließen|Zurück|Weiter|Fertig|Löschen|Ändern|Bearbeiten|Teilen|Senden|Hinzufügen|Hilfe|Termine|Übersicht|Verwaltung|Darstellung|Entwurf|Foto|Bild|Bilder|Name|Preis|Notiz|Idee|Ideen|Verwerfen|Neu|Lädt|Abmelden|Kreis|Kreise|Einladen|Einladung|Link|Kosten|Geschenk|Geschenke)\b/;
// Plain words that are no German shown to people.
const ALLOW = new Set(['Wunschliste', 'Deutsch', 'English', 'Chats', 'Chat', 'Claude', 'Escape', 'Enter', 'Tab', 'OK', 'Amazon', 'Edel']);
// Class names, selectors, regular expressions as text, media queries, storage keys.
const CODE = /[_\[\]=<>|^]|^\(|^[a-z0-9]+(?:-[a-z0-9]+)+$/;
const WORD = /^[a-z0-9.:-]+$/; // one word in small letters: a class name or key, unless it is a German word
const plain = (text) => /[A-Za-zÄÖÜäöü]/.test(text) && !ALLOW.has(text.trim()) && !CODE.test(text.trim());
const shown = (text) => plain(text) && !WORD.test(text.trim());
export const looksGerman = (text) => plain(text) && (GERMAN.test(text) || GERMAN_CAP.test(text));
// Where a text is meant for people whatever its words: shown by h() (from the third argument on), in these calls,
// or as one of these properties.
const UI_CALLS = new Set(['toast', 'confirmSheet', 'sheet', 'field', 'choiceGroup', 'alert', 'confirm']);
const UI_PROPS = new Set(['aria-label', 'title', 'placeholder', 'alt', 'label', 'hint', 'text', 'dropLabel', 'caption', 'heading', 'lead', 'okLabel']);
function uiPlaces(toks) {
  const places = new Set();
  const stack = [];
  toks.forEach((tok, k) => {
    if (tok.type === 'sign' && '([{'.includes(tok.value)) {
      const before = toks[k - 1];
      stack.push({ name: tok.value === '(' && before?.type === 'word' ? before.value : null, arg: 0 });
      return;
    }
    if (tok.type === 'sign' && ')]}'.includes(tok.value)) { stack.pop(); return; }
    const top = stack[stack.length - 1];
    if (tok.type === 'sign' && tok.value === ',' && top) { top.arg += 1; return; }
    if (tok.type !== 'str' && tok.type !== 'tpl') return;
    const key = toks[k - 2];
    const prop = toks[k - 1]?.value === ':' && key && UI_PROPS.has(key.value);
    if (prop || (top && ((top.name === 'h' && top.arg >= 2) || UI_CALLS.has(top.name)))) places.add(tok);
  });
  return places;
}

// For one file: keys (German texts in t() and friends), German left outside, and keys built with ${…} (not allowed).
export function scan(file) {
  const src = fs.readFileSync(file, 'utf8');
  const toks = tokens(src);
  const keyToks = new Set();
  const keys = [];
  const bad = [];
  toks.forEach((tok, k) => {
    if (tok.type !== 'word' || !Object.hasOwn(CALLS, tok.value)) return;
    const before = toks[k - 1];
    if (toks[k + 1]?.value !== '(' || (before && (NOT_A_CALL.has(before.value)))) return;
    const { list } = args(toks, k + 1);
    for (const n of CALLS[tok.value]) {
      const arg = list[n];
      if (!arg || arg.length !== 1 || !['str', 'tpl'].includes(arg[0].type)) continue;
      keyToks.add(arg[0]);
      if (arg[0].dynamic) bad.push({ line: arg[0].line, text: textOf(arg[0]) });
      else keys.push({ key: arg[0].value, line: arg[0].line });
    }
  });
  // "de-only" on a line, or everything between "de-only-start" and "de-only-end"
  const quiet = new Set();
  let from = null;
  for (const tok of toks.filter((x) => x.type === 'comment' && x.value.includes('de-only'))) {
    if (tok.value.includes('de-only-start')) from = tok.line;
    else if (tok.value.includes('de-only-end') && from != null) { for (let n = from; n <= tok.line; n += 1) quiet.add(n); from = null; }
    else quiet.add(tok.line);
  }
  const ui = uiPlaces(toks);
  const left = SKIP_FILES.has(path.basename(file)) ? []
    : toks.filter((tok) => (tok.type === 'str' || tok.type === 'tpl') && !keyToks.has(tok) && !quiet.has(tok.line)
      && (looksGerman(textOf(tok)) || (ui.has(tok) && shown(textOf(tok)))))
      .map((tok) => ({ line: tok.line, text: textOf(tok) }));
  return { keys, left, bad };
}

// Run by itself: what is left in the files named (or all), and which keys still lack English.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = process.argv.length > 2 ? process.argv.slice(2).map((f) => path.resolve(f)) : appFiles();
  let open = 0;
  for (const file of files) {
    const { keys, left, bad } = scan(file);
    const missing = keys.filter(({ key }) => !Object.hasOwn(EN, key));
    if (!left.length && !bad.length && !missing.length) continue;
    console.log(`\n${path.relative(JS, file)}: ${left.length} German left, ${missing.length} without English, ${bad.length} keys with \${}`);
    for (const { line, text } of left) console.log(`  ${line}  left: ${JSON.stringify(text)}`);
    for (const { line, key } of missing) console.log(`  ${line}  no English: ${JSON.stringify(key)}`);
    for (const { line, text } of bad) console.log(`  ${line}  key with \${}: ${JSON.stringify(text)}`);
    open += left.length + missing.length + bad.length;
  }
  console.log(open ? `\n${open} open` : 'nothing open');
}
