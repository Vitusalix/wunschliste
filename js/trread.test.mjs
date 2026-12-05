// Test: node js/trread.test.mjs   Every text in here is invented.
import assert from 'node:assert/strict';
import { due, fingerprint, keep, prune, READ_LIMIT, withKept } from './trread.js';
import { localize } from './trtext.js';

let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log(`ok  ${name}`); };
const FIELDS = { wishes: ['title', 'note'], messages: ['body'], gifts: ['title', 'note'] };

test('a fingerprint changes with the text', () => {
  assert.equal(fingerprint('Jacke'), fingerprint('Jacke'));
  assert.notEqual(fingerprint('Jacke'), fingerprint('Jacken'));
  assert.notEqual(fingerprint('ab'), fingerprint('ba'));
});

test('kept translations fill only fields without one, and only for the same text', () => {
  const kept = { 'wishes:w1:title': { f: fingerprint('Jacke'), tr: { lang: 'de', en: 'Jacket' } },
    'wishes:w1:note': { f: fingerprint('alt'), tr: { lang: 'de', en: 'old' } } };
  const row = { id: 'w1', title: 'Jacke', note: 'neu', tr: null };
  const filled = withKept('wishes', row, FIELDS.wishes, kept);
  assert.deepEqual(filled.tr, { title: { lang: 'de', en: 'Jacket' } });
  assert.equal(localize(filled, FIELDS.wishes, 'en').title, 'Jacket');
  assert.equal(row.tr, null);
  const own = { id: 'w1', title: 'Jacke', tr: { title: { lang: 'de', en: 'Coat' } } };
  assert.equal(withKept('wishes', own, FIELDS.wishes, kept), own);
  assert.equal(withKept('wishes', { id: 'w2', title: 'Jacke' }, FIELDS.wishes, kept).tr, undefined);
});

test('due: only open texts, not twice in a visit, within the limit', () => {
  const byKind = { wishes: [{ id: 'w1', title: 'Jacke', note: '', tr: null }, { id: 'w2', title: 'Hut', tr: { title: { lang: 'de', en: 'Hat' } } }],
    messages: [{ id: 'm1', body: 'Hallo zusammen', tr: null }], gifts: [] };
  const tried = new Set();
  const items = due(byKind, FIELDS, {}, tried);
  assert.deepEqual(items.map((i) => [i.key, i.kind, i.fields]), [['w_w1', 'wishes', ['title']], ['m_m1', 'messages', ['body']]]);
  keep({}, items, new Map(), tried);
  assert.equal(due(byKind, FIELDS, {}, tried).length, 0);
  const many = { wishes: Array.from({ length: 200 }, (_, i) => ({ id: `x${i}`, title: `Wunsch ${i}`, note: `Notiz ${i}` })) };
  const some = due(many, FIELDS, {}, new Set());
  assert.equal(some.reduce((n, i) => n + i.fields.length, 0), READ_LIMIT);
});

test('keep: answers go in under the text they belong to, a missing answer is not kept', () => {
  const kept = {};
  const tried = new Set();
  const row = { id: 'w1', title: 'Jacke', note: 'grün' };
  const items = [{ key: 'w_w1', kind: 'wishes', row, fields: ['title', 'note'] }];
  const added = keep(kept, items, new Map([['w_w1', { title: { lang: 'de', en: 'Jacket' } }]]), tried);
  assert.equal(added, 1);
  assert.deepEqual(kept, { 'wishes:w1:title': { f: fingerprint('Jacke'), tr: { lang: 'de', en: 'Jacket' } } });
  assert.equal(tried.size, 2);
  assert.equal(withKept('wishes', { ...row, title: 'Winterjacke' }, FIELDS.wishes, kept).tr, undefined);
});

test('prune: entries of rows this device no longer has go', () => {
  const kept = { 'wishes:w1:title': { f: 'a', tr: {} }, 'wishes:w9:title': { f: 'b', tr: {} }, 'messages:w1:body': { f: 'c', tr: {} } };
  assert.deepEqual(Object.keys(prune(kept, { wishes: [{ id: 'w1' }], messages: [] })), ['wishes:w1:title']);
});

console.log(`\n${passed} passed`);
