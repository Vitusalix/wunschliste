// Unit test for js/drafts.js. Run: node js/drafts.test.mjs
import assert from 'node:assert/strict';
import { isEmpty, contentOf, loadDrafts, saveDraft, removeDraft, makeAttempt, findSaved, openDrafts } from './drafts.js';

// A stand-in for the browser storage that can also be full, blocked or forgetful.
const store = new Map();
let mode = 'ok';
globalThis.localStorage = {
  get length() { if (mode === 'blocked') throw new Error('SecurityError'); return store.size; },
  key: (i) => [...store.keys()][i],
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => {
    if (mode === 'full' || mode === 'blocked') throw new Error('QuotaExceededError');
    if (mode !== 'forgets') store.set(key, value);
  },
  removeItem: (key) => { if (mode === 'blocked') throw new Error('SecurityError'); store.delete(key); },
};

let passed = 0;
const test = (name, fn) => { store.clear(); mode = 'ok'; fn(); passed += 1; console.log(`ok  ${name}`); };
const draft = (extra = {}) => ({ id: 'd1', title: 'Socken', url: '', price: '', currency: 'EUR', note: '', favorite: false,
  orWith: null, autoTitle: '', looked: false, shopImage: null, photos: 0, attempt: null, ...extra });
const later = () => { const until = Date.now() + 2; while (Date.now() < until); };

test('saved and read back with everything in it', () => {
  const full = draft({ url: 'https://a.de/x', price: '12', currency: 'USD', note: 'Größe M\n„rot“', favorite: true,
    orWith: 'w-7', autoTitle: 'Socken', looked: true, shopImage: 'https://a.de/i.jpg', photos: 2 });
  assert.equal(saveDraft('anna', full), true);
  const { updated, ...back } = loadDrafts('anna')[0];
  assert.deepEqual(back, full);
  assert.ok(updated);
});
test('several drafts, newest first; saving again replaces and moves to the front', () => {
  saveDraft('anna', draft({ id: 'a' })); later();
  saveDraft('anna', draft({ id: 'b' })); later();
  assert.deepEqual(loadDrafts('anna').map((d) => d.id), ['b', 'a']);
  saveDraft('anna', draft({ id: 'a', title: 'Mütze' }));
  assert.deepEqual(loadDrafts('anna').map((d) => [d.id, d.title]), [['a', 'Mütze'], ['b', 'Socken']]);
});
test('other people on the same device see nothing of it', () => {
  saveDraft('anna', draft());
  assert.deepEqual(loadDrafts('ben'), []);
  assert.deepEqual(loadDrafts('ann'), []); // not even when the id starts the same
  assert.deepEqual(loadDrafts(''), []);
  assert.deepEqual(loadDrafts(undefined), []);
});
test('removing one leaves the others, also those of other people', () => {
  saveDraft('anna', draft({ id: 'a' }));
  saveDraft('anna', draft({ id: 'b' }));
  saveDraft('ben', draft({ id: 'a' }));
  removeDraft('anna', 'a');
  assert.deepEqual(loadDrafts('anna').map((d) => d.id), ['b']);
  assert.deepEqual(loadDrafts('ben').map((d) => d.id), ['a']);
});
test('empty forms are never kept', () => {
  for (const empty of [{}, { favorite: true }, { photos: 3 }, { title: '  ' }, { currency: 'USD' }]) {
    assert.equal(isEmpty(draft({ title: '', ...empty })), true);
    assert.equal(saveDraft('anna', draft({ title: '', ...empty })), false);
  }
  assert.equal(store.size, 0);
  for (const some of [{ title: 'x' }, { url: 'x' }, { price: '5' }, { note: 'x' }]) assert.equal(isEmpty(draft({ title: '', ...some })), false);
});
test('without a person nothing is kept', () => {
  assert.equal(saveDraft(undefined, draft()), false);
  assert.equal(store.size, 0);
});
test('storage full, blocked or forgetful: says so and does not crash', () => {
  for (const broken of ['full', 'blocked', 'forgets']) {
    mode = broken;
    assert.equal(saveDraft('anna', draft()), false, broken);
    assert.deepEqual(loadDrafts('anna'), [], broken);
    removeDraft('anna', 'd1');
  }
});
test('storage full while changing a draft: the older text stays', () => {
  saveDraft('anna', draft());
  mode = 'full';
  assert.equal(saveDraft('anna', draft({ title: 'Socken, dicke' })), false);
  assert.equal(loadDrafts('anna')[0].title, 'Socken');
});
test('no storage at all', () => {
  const kept = globalThis.localStorage;
  delete globalThis.localStorage;
  assert.equal(saveDraft('anna', draft()), false);
  assert.deepEqual(loadDrafts('anna'), []);
  removeDraft('anna', 'd1');
  globalThis.localStorage = kept;
});
test('broken and foreign entries are skipped, good ones still shown', () => {
  saveDraft('anna', draft());
  for (const [i, bad] of ['', '{', 'null', '[]', '7', '"x"', '{}', '{"title":5}'].entries()) store.set(`wunschliste-draft:anna:bad${i}`, bad);
  store.set('wunschliste-seen', '{}');
  assert.deepEqual(loadDrafts('anna').map((d) => d.id), ['d1']);
});
test('odd values are put right instead of reaching the form', () => {
  store.set('wunschliste-draft:anna:x', JSON.stringify({ title: 'T'.repeat(9000), currency: 'CHF', favorite: 'yes', photos: -2,
    shopImage: 5, attempt: 'x', note: null, orWith: { id: 'x' } }));
  const [d] = loadDrafts('anna');
  assert.deepEqual([d.title.length, d.currency, d.favorite, d.photos, d.shopImage, d.attempt, d.note, d.orWith],
    [2000, 'EUR', false, 0, null, null, '', null]);
});
test('content notices every visible change and nothing else', () => {
  const base = contentOf(draft());
  for (const change of [{ title: 'a' }, { url: 'a' }, { price: '1' }, { currency: 'USD' }, { note: 'a' }, { favorite: true }, { photos: 1 }]) {
    assert.notEqual(contentOf(draft(change)), base);
  }
  assert.equal(contentOf(draft({ looked: true, shopImage: 'x', attempt: {}, updated: 'x' })), base);
});

const wish = (extra = {}) => ({ id: 'w1', owner_id: 'anna', title: 'Socken', url: null, price: null, note: null, ...extra });
const fields = { title: 'Socken', url: null, price: null, note: null };
test('lost answer: the wish that arrived is found', () => {
  const attempt = makeAttempt(fields, [], 'anna', draft());
  assert.equal(findSaved(attempt, [wish()], 'anna').id, 'w1');
  assert.equal(findSaved(JSON.parse(JSON.stringify(attempt)), [wish()], 'anna').id, 'w1'); // also after a restart
});
test('a wish that was there before is not mistaken for it', () => {
  const attempt = makeAttempt(fields, [wish()], 'anna', draft());
  assert.equal(findSaved(attempt, [wish()], 'anna'), null);
  assert.equal(findSaved(attempt, [wish(), wish({ id: 'w2' })], 'anna').id, 'w2');
});
test('other text, other people, deleted or gifted wishes do not count', () => {
  const attempt = makeAttempt(fields, [], 'anna', draft());
  for (const other of [{ title: 'Schal' }, { url: 'https://a.de' }, { price: '5 €' }, { note: 'rot' }, { owner_id: 'ben' },
    { deleted_at: 'x' }, { gifted_at: 'x' }]) assert.equal(findSaved(attempt, [wish(other)], 'anna'), null);
  assert.equal(findSaved(null, [wish()], 'anna'), null);
});
test('a draft that turned out to be saved disappears, a changed one stays', () => {
  const attempt = makeAttempt(fields, [], 'anna', draft());
  saveDraft('anna', draft({ attempt }));
  saveDraft('anna', draft({ id: 'd2', attempt, note: 'doch lieber rot' }));
  saveDraft('anna', draft({ id: 'd3', title: 'Schal' }));
  assert.deepEqual(openDrafts('anna', []).map((d) => d.id).sort(), ['d1', 'd2', 'd3']);
  assert.deepEqual(openDrafts('anna', [wish()]).map((d) => d.id).sort(), ['d2', 'd3']);
  assert.equal(store.has('wunschliste-draft:anna:d1'), false);
});
console.log(`drafts: ${passed}/${passed} passed`);
