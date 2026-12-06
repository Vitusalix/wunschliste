// Test: node js/trtext.test.mjs   Every text in here is invented.
import assert from 'node:assert/strict';
import { chunks, langOf, localize, missing, prepareRow, rowTr, sameText, shown, TR_LIMITS } from './trtext.js';
import { checkTexts, LIMITS } from '../supabase/functions/translate/request.ts';

let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log(`ok  ${name}`); };

test('the limits are the same in the app and in the function', () => {
  assert.deepEqual(TR_LIMITS, { count: LIMITS.count, text: LIMITS.text, chars: LIMITS.chars });
});
test('a person reads English only if they chose it', () => {
  assert.deepEqual([langOf({ lang: 'en' }), langOf({ lang: 'de' }), langOf({}), langOf(null), langOf({ lang: 'fr' })], ['en', 'de', 'de', 'de', 'de']);
});
test('links go out as numbers, empty fields stay home, and the function takes what the app sends', () => {
  const p = prepareRow('w1', { title: 'Jacke', note: 'in Grün https://shop.example/a?x=1 oder www.laden.example/b', price: '' });
  assert.deepEqual(p.texts, [{ id: 'w1.title', text: 'Jacke' }, { id: 'w1.note', text: 'in Grün [Link 1] oder [Link 2]' }]);
  assert.deepEqual(p.links, { 'w1.title': [], 'w1.note': ['https://shop.example/a?x=1', 'www.laden.example/b'] });
  assert.ok('texts' in checkTexts({ texts: p.texts }));
});
test('personal links and codes never leave, a field of only links has nothing to translate', () => {
  const p = prepareRow('m1', { body: 'mein Link: https://vitusalix.github.io/wunschliste/#k=K7QM-2XTR-9HBW', note: 'https://shop.example/x' });
  assert.deepEqual(p.texts, []);
  assert.deepEqual(rowTr('m1', { body: 'x', note: 'https://shop.example/x' }, p, {}), { body: { lang: 'none' }, note: { lang: 'none' } });
});
test('pieces stay within count and length, nothing is lost or doubled', () => {
  const texts = Array.from({ length: 95 }, (_, i) => ({ id: `t${i}`, text: 'x'.repeat(i % 7 === 0 ? 1900 : 50) }));
  const parts = chunks(texts);
  assert.deepEqual(parts.flat(), texts);
  for (const part of parts) {
    assert.ok(part.length <= TR_LIMITS.count);
    assert.ok(part.reduce((s, t) => s + t.text.length, 0) <= TR_LIMITS.chars);
    assert.ok('texts' in checkTexts({ texts: part }));
  }
});
test('the answer becomes tr: other language only, links back in place', () => {
  const fields = { title: 'Jacke', note: 'in Grün [x] https://shop.example/a' };
  const p = prepareRow('w1', fields);
  const tr = rowTr('w1', fields, p, {
    'w1.title': { lang: 'de', en: 'Jacket' },
    'w1.note': { lang: 'de', en: 'in green [x] [Link 1]' },
  });
  assert.deepEqual(tr, { title: { lang: 'de', en: 'Jacket' }, note: { lang: 'de', en: 'in green [x] https://shop.example/a' } });
});
test('a "translation" that is the text itself is not kept, so no "Original" switch shows', () => {
  const fields = { title: 'LEGO Technic 42115' };
  const tr = rowTr('w2', fields, prepareRow('w2', fields), { 'w2.title': { lang: 'de', en: 'LEGO Technic 42115' } });
  assert.deepEqual(tr, { title: { lang: 'de' } });
  assert.equal(localize({ title: fields.title, tr }, ['title'], 'en').tr_shown, undefined);
});
test('a translation that lost, added or doubled a link is not used; a missing answer leaves the field out', () => {
  const fields = { title: 'A', note: 'B https://shop.example/a', body: 'C' };
  const p = prepareRow('r', fields);
  assert.deepEqual(rowTr('r', fields, p, { 'r.note': { lang: 'de', en: 'B' }, 'r.title': { lang: 'de', en: 'A [Link 1]' } }),
    { title: { lang: 'de' }, note: { lang: 'de' } });
  assert.deepEqual(rowTr('r', fields, p, { 'r.note': { lang: 'de', en: '[Link 1] B [Link 1]' } }), { note: { lang: 'de' } });
  assert.equal(rowTr('r', { title: 'A' }, prepareRow('r', { title: 'A' }), {}), null);
});
test('what a reader sees: the translation into their language, else the text itself', () => {
  const row = { title: 'Jacke', note: 'Grün', body: '', tr: { title: { lang: 'de', en: 'Jacket' }, note: { lang: 'none' } } };
  assert.deepEqual(shown(row, 'title', 'en'), { text: 'Jacket', translated: true, original: 'Jacke' });
  assert.deepEqual(shown(row, 'title', 'de'), { text: 'Jacke', translated: false });
  assert.deepEqual(shown(row, 'note', 'en'), { text: 'Grün', translated: false });
  assert.deepEqual(shown({ title: 'Jacke', tr: null }, 'title', 'en'), { text: 'Jacke', translated: false });
  assert.deepEqual(shown({ title: 'Jacke', tr: { title: { lang: 'de', en: '' } } }, 'title', 'en'), { text: 'Jacke', translated: false });
  assert.deepEqual(shown({ title: 'Jacke', tr: { title: 'x' } }, 'title', 'en'), { text: 'Jacke', translated: false });
});
test('a translation that differs only in case, punctuation or emoji is no translation ("Ja" stays "Ja")', () => {
  assert.equal(sameText('Ja', 'Ja.'), true);
  assert.equal(sameText('ja!', 'Ja'), true);
  assert.equal(sameText('Super 👍', 'super'), true);
  assert.equal(sameText('Ja', 'Yes'), false);
  const fields = { body: 'Ja' };
  assert.deepEqual(rowTr('m', fields, prepareRow('m', fields), { 'm.body': { lang: 'other', de: 'Ja.', en: 'Yes' } }), { body: { lang: 'other', en: 'Yes' } });
  const saved = { body: 'Ja', tr: { body: { lang: 'other', de: 'Ja.', en: 'Yes' } } };
  assert.deepEqual(shown(saved, 'body', 'de'), { text: 'Ja', translated: false });
  assert.equal(localize(saved, ['body'], 'de').tr_shown, undefined);
  assert.deepEqual(shown(saved, 'body', 'en'), { text: 'Yes', translated: true, original: 'Ja' });
});
test('missing: a field with text but no tr entry', () => {
  assert.equal(missing({ title: 'A', note: null, tr: null }, ['title', 'note']), true);
  assert.equal(missing({ title: 'A', note: '', tr: { title: { lang: 'none' } } }, ['title', 'note']), false);
  assert.equal(missing({ title: 'A', note: 'B', tr: { title: { lang: 'de' } } }, ['title', 'note']), true);
});
test('localize: the reader\'s language on screen, the texts as written kept for "Original"', () => {
  const row = { id: 'w1', title: 'Teekanne aus Glas', note: 'gern groß', price: '20 €',
    tr: { title: { lang: 'de', en: 'Glass teapot' }, note: { lang: 'none' } } };
  const en = localize(row, ['title', 'note'], 'en');
  assert.equal(en.title, 'Glass teapot');
  assert.equal(en.note, 'gern groß');
  assert.equal(en.price, '20 €');
  assert.deepEqual(en.tr_original, { title: 'Teekanne aus Glas' });
  assert.equal(en.tr_shown, 'translation');
  const back = localize(row, ['title', 'note'], 'en', true);
  assert.equal(back.title, 'Teekanne aus Glas');
  assert.equal(back.tr_shown, 'original');
  assert.equal(localize(row, ['title', 'note'], 'de'), row);
  assert.equal(localize({ id: 'm1', body: 'Hi', tr: null }, ['body'], 'en').tr_shown, undefined);
  assert.equal(row.title, 'Teekanne aus Glas');
});
console.log(`\n${passed} passed`);
