// Test for the fixed texts in two languages (js/i18n.js, js/i18n/). Run: node js/i18n.test.mjs
// Fails when a German text has no English, when an English text has no German any more (the German was changed or
// removed: its English would be lost without a word), when the {variables} differ, when a German text was left outside
// of t() and when a file grows past 400 lines.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { t, tn, tp, setLang, lang, locale } from './i18n.js';
import { EN, PARTS } from './i18n/en.js';
import { appFiles, scan, JS } from './i18n/scan.mjs';

let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log(`ok  ${name}`); };
const rel = (file) => path.relative(JS, file).replace(/\\/g, '/');
const list = (items) => `\n  ${items.slice(0, 40).join('\n  ')}${items.length > 40 ? `\n  … and ${items.length - 40} more` : ''}`;

const found = appFiles().map((file) => ({ file, ...scan(file) }));
const keys = new Map(); // German text -> where it is used
for (const { file, keys: ks } of found) for (const { key, line } of ks) if (!keys.has(key)) keys.set(key, `${rel(file)}:${line}`);
const vars = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

test('German stays German, English is used when chosen, a missing English shows German', () => {
  assert.equal(lang(), 'de');
  assert.equal(t('Speichern'), 'Speichern');
  assert.equal(t('{n} von {total}', { n: 3, total: 5 }), '3 von 5');
  assert.equal(tn(1, '{n} Wunsch', '{n} Wünsche'), '1 Wunsch');
  assert.equal(tn(0, '{n} Wunsch', '{n} Wünsche'), '0 Wünsche');
  assert.deepEqual(tp('Von {name}!', { name: { node: true } }), ['Von ', { node: true }, '!']);
  assert.equal(locale(), 'de-DE');
  const any = Object.keys(EN)[0];
  setLang('en');
  assert.equal(locale(), 'en-GB');
  if (any) assert.equal(t(any), EN[any]);
  assert.equal(t('Gibt es nicht auf Englisch {x}', { x: 1 }), 'Gibt es nicht auf Englisch 1');
  setLang('de');
});

test('every German text in t(), tn(), tp() and mark() has English', () => {
  const missing = [...keys].filter(([key]) => !Object.hasOwn(EN, key) || !EN[key].trim()).map(([key, at]) => `${at}  ${JSON.stringify(key)}`);
  assert.equal(missing.length, 0, `${missing.length} without English:${list(missing)}`);
});

test('every English text still has its German in the code', () => {
  const orphans = Object.entries(PARTS).flatMap(([part, texts]) => Object.keys(texts).filter((key) => !keys.has(key))
    .map((key) => `en-${part}.js  ${JSON.stringify(key)}`));
  assert.equal(orphans.length, 0, `${orphans.length} English texts whose German is gone:${list(orphans)}`);
});

test('no German text is in two English files', () => {
  const seen = new Map();
  const twice = [];
  for (const [part, texts] of Object.entries(PARTS)) {
    for (const key of Object.keys(texts)) {
      if (seen.has(key)) twice.push(`en-${seen.get(key)}.js and en-${part}.js  ${JSON.stringify(key)}`);
      seen.set(key, part);
    }
  }
  assert.equal(twice.length, 0, `twice:${list(twice)}`);
});

test('German and English have the same {variables}', () => {
  const differ = Object.entries(EN).filter(([de, en]) => vars(de) !== vars(en)).map(([de, en]) => `${JSON.stringify(de)} -> ${JSON.stringify(en)}`);
  assert.equal(differ.length, 0, `variables differ:${list(differ)}`);
});

test('no key is built with ${…} (it could never be found in the English)', () => {
  const bad = found.flatMap(({ file, bad: b }) => b.map(({ line, text }) => `${rel(file)}:${line}  ${JSON.stringify(text)}`));
  assert.equal(bad.length, 0, `use {name} and t(text, { name }) instead:${list(bad)}`);
});

test('no German text is left outside of t() (or marked "de-only")', () => {
  const left = found.flatMap(({ file, left: l }) => l.map(({ line, text }) => `${rel(file)}:${line}  ${JSON.stringify(text)}`));
  assert.equal(left.length, 0, `${left.length} German texts left:${list(left)}`);
});

test('no file of the app has more than 400 lines', () => {
  const all = [...appFiles(), ...fs.readdirSync(path.join(JS, 'i18n')).map((f) => path.join(JS, 'i18n', f))];
  const long = all.map((file) => [file, fs.readFileSync(file, 'utf8').split('\n').length - 1]).filter(([, n]) => n > 400)
    .map(([file, n]) => `${rel(file)}: ${n}`);
  assert.equal(long.length, 0, `too long:${list(long)}`);
});

console.log(`\n${passed} passed`);
