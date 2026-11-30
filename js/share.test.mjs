// Unit test for js/share.js and for the share part of sw.js. Run: node js/share.test.mjs
// Every text in here is invented.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { noteAfterShop, readShare, SHARE_KEYS } from './share.js';

const source = readFileSync(new URL('./preview.js', import.meta.url), 'utf8').match(/export (function findUrl[\s\S]*?\n})/)[1];
const findUrl = new Function(`${source}; return findUrl;`)();
const read = (shared) => readShare(shared, findUrl);
const ONE = 'https://shop.example.com/a';
const TWO = 'https://shop.example.com/b';

let passed = 0;
const test = async (name, fn) => { await fn(); passed += 1; console.log(`ok  ${name}`); };

await test('a note with several lines opens the import with the full text, line breaks and all', () => {
  const text = `Kissen\n${ONE}\n\nDecke in Blau\nam liebsten weich`;
  assert.deepEqual(read({ text }), { list: text });
  assert.deepEqual(read({ text: text.replace(/\n/g, '\r\n') }), { list: text });
});
await test('a title of the note becomes the first line', () => {
  assert.deepEqual(read({ title: 'Wünsche', text: `Kissen\n${ONE}` }), { list: `Wünsche\nKissen\n${ONE}` });
});
await test('several links open the import, even in one line', () => {
  assert.deepEqual(read({ text: `${ONE} ${TWO}` }), { list: `${ONE} ${TWO}` });
});
await test('a single link stays a single wish', () => {
  assert.deepEqual(read({ url: ONE }), { url: ONE, title: '', note: '', shared: [] });
  assert.deepEqual(read({ text: ONE }), { url: ONE, title: '', note: '', shared: [] });
});
await test('text around a single link is a suggestion for the name', () => {
  assert.deepEqual(read({ text: `Teekanne aus Glas ${ONE}` }), { url: ONE, title: 'Teekanne aus Glas', note: '', shared: [{ text: 'Teekanne aus Glas', page: false }] });
  assert.equal(read({ text: `Schau mal: ${ONE} die ist toll` }).title, 'Schau mal: die ist toll');
});
await test('title, text and link of a shop say the same only once', () => {
  const got = read({ title: 'Teekanne aus Glas', text: `Teekanne aus Glas ${ONE}`, url: ONE });
  assert.deepEqual([got.url, got.title, got.note], [ONE, 'Teekanne aus Glas', '']);
});
await test('a part that is only inside another word is not the same: nothing is thrown away', () => {
  assert.deepEqual(read({ title: 'Tee', text: 'Teekanne' }), { list: 'Tee\nTeekanne' });
  assert.deepEqual(read({ title: 'Uhr', text: 'Uhrenarmband\nSchal' }), { list: 'Uhr\nUhrenarmband\nSchal' });
  assert.deepEqual(read({ title: 'Kanne Tee', text: 'Tee aus der Kanne' }), { list: 'Kanne Tee\nTee aus der Kanne' });
  const got = read({ title: 'Tee', text: `Teekanne ${ONE}` });
  assert.ok(got.title === 'Tee' && got.note === 'Teekanne');
});
await test('a page shared by the browser is always one wish, also with a long title', () => {
  const name = 'Blaue Wolldecke mit Fransen, extra groß, sehr weich, für das Sofa : Beispielshop.de: Küche und Haushalt';
  for (const shared of [{ title: name, text: ONE }, { title: name, url: ONE }, { title: name, text: ONE, url: ONE }]) {
    const got = read(shared);
    assert.equal(got.url, ONE);
    assert.ok(got.title.length <= 60 && got.note.length > 0, JSON.stringify(got));
    for (const word of name.split(/[\s,:]+/).filter(Boolean)) assert.ok(`${got.title} ${got.note}`.includes(word), word);
  }
  const wild = 'Wort'.repeat(60);
  const cut = read({ title: wild, url: ONE });
  assert.ok(cut.title.length <= 120 && cut.note === wild, JSON.stringify(cut));
});
await test('a phrase of a shop app is a suggestion, with the page title if there is one', () => {
  const got = read({ title: 'Teekanne', text: `Schau dir das mal an: ${ONE}` });
  assert.deepEqual([got.url, got.title, got.note], [ONE, 'Teekanne', 'Schau dir das mal an']);
  assert.deepEqual([read({ text: `Schau dir das mal an: ${ONE}` }).title, read({ text: `Schau dir das mal an: ${ONE}` }).note], ['Schau dir das mal an', '']);
});
await test('a note called "Wunschliste" with one line gives that line its name', () => {
  const got = read({ title: 'Wunschliste', text: `Teekanne ${ONE}` });
  assert.deepEqual([got.url, got.title, got.note], [ONE, 'Teekanne', 'Wunschliste']);
});
await test('a note with a body of two lines is a list, even if only one has words', () => {
  assert.deepEqual(read({ text: `Teekanne\n${ONE}` }), { list: `Teekanne\n${ONE}` });
  assert.deepEqual(read({ text: 'Teekanne\nDecke' }), { list: 'Teekanne\nDecke' });
});
await test('text without a link: short as a name, long to the import, nothing for nothing', () => {
  assert.deepEqual(read({ text: 'Teekanne' }), { title: 'Teekanne' });
  const long = 'Wort '.repeat(40).trim();
  assert.deepEqual(read({ text: long }), { list: long });
  assert.deepEqual(read({ title: 'Notiz', text: 'Kissen' }), { list: 'Notiz\nKissen' });
  for (const none of [{}, { text: '  ' }, { title: '', text: '', url: '' }, { text: null }]) assert.equal(read(none), null);
});
const wordsOf = (text) => text.split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).filter(Boolean);
await test('no text gets lost in any combination', () => {
  let seed = 3;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  const word = () => ['Kissen', 'Kissenbezug', 'Tee', 'Teekanne', 'blau', 'Größe', 'XL', ONE, ONE, TWO, 'weich', 'Decke,'][rnd(12)];
  for (let i = 0; i < 2000; i += 1) {
    const part = () => Array.from({ length: rnd(4) }, () => Array.from({ length: 1 + rnd(6) }, word).join(' ')).join(['\n', '\r\n', ' '][rnd(3)]);
    const shared = { title: part(), text: part(), url: rnd(3) ? '' : ONE };
    const result = read(shared);
    const said = new Set(wordsOf([result?.list, result?.url, result?.title, result?.note].filter(Boolean).join(' ')));
    for (const token of wordsOf(`${shared.title} ${shared.text} ${shared.url}`)) {
      assert.ok(said.has(token), `${JSON.stringify(shared)} -> ${JSON.stringify(result)} lost ${token}`);
    }
  }
});

await test('the shop knows the name: what somebody wrote goes into the note, a page title that says the same does not', () => {
  const page = [{ text: 'Blaue Wolldecke weich : Beispielshop: Haushalt', page: true }];
  assert.equal(noteAfterShop(page, 'Blaue Wolldecke weich', 'x', 'x'), '');
  assert.equal(noteAfterShop(page, 'Ganz anderes Ding', '', ''), 'Blaue Wolldecke weich : Beispielshop: Haushalt');
  const text = [{ text: 'Schau dir das mal an', page: false }];
  assert.equal(noteAfterShop(text, 'Wolldecke', '', ''), 'Schau dir das mal an');
  assert.equal(noteAfterShop([{ text: 'Wolldecke blau', page: false }], 'Blaue Wolldecke, Wolldecke blau weich', '', ''), '');
});
await test('the shop name never pushes out a note somebody wrote in the meantime', () => {
  const text = [{ text: 'Schau dir das mal an', page: false }];
  assert.equal(noteAfterShop(text, 'Wolldecke', 'Größe 2', ''), 'Größe 2\nSchau dir das mal an');
  assert.equal(noteAfterShop(text, 'Wolldecke', 'Größe 2, schau dir das mal an', ''), 'Größe 2, schau dir das mal an');
  assert.equal(noteAfterShop(text, 'Wolldecke', 'x'.repeat(995), ''), null);
});

// The service worker: only share addresses are taken over, and the server gets nothing but the plain page.
const worker = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
function load() {
  const listeners = {};
  const fetched = [];
  const self = { addEventListener: (type, fn) => { listeners[type] = fn; }, navigator: { userAgent: 'x' }, skipWaiting() {},
    clients: { claim() {}, matchAll: async () => [] }, registration: { scope: 'https://site.example.com/wunschliste/' } };
  const fetch = (target, options) => { fetched.push([String(target), options]); return Promise.resolve('page'); };
  vm.runInNewContext(worker, { self, fetch, URL });
  const ask = (url, mode = 'navigate') => {
    let answer = 'untouched';
    listeners.fetch?.({ request: { url, mode }, respondWith: (promise) => { answer = promise; } });
    return answer;
  };
  return { ask, fetched, listeners };
}
const SITE = 'https://site.example.com/wunschliste/';

await test('sw.js: a shared text is answered with the plain page, the text never goes to the server', async () => {
  for (const key of SHARE_KEYS) {
    const { ask, fetched } = load();
    assert.equal(await ask(`${SITE}?${key}=Kissen%0Ageheim`), 'page', key);
    assert.deepEqual(fetched.map(([target]) => target), [SITE]);
    assert.ok(!JSON.stringify(fetched).includes('geheim'), key);
  }
});
await test('sw.js: everything else is left alone', () => {
  const { ask, fetched } = load();
  for (const url of [SITE, `${SITE}#/me`, `${SITE}?as=t1`, `${SITE}#/p/1?share_text=x`]) assert.equal(ask(url), 'untouched', url);
  assert.equal(ask(`${SITE}js/app.js`, 'no-cors'), 'untouched');
  assert.equal(ask(`${SITE}?share_text=x`, 'cors'), 'untouched');
  assert.equal(fetched.length, 0);
});
await test('sw.js: a path inside the app with a share parameter is no share', () => {
  const { ask, fetched } = load();
  assert.equal(ask(`${SITE}js/app.js?share_text=x`), 'untouched');
  assert.equal(ask('https://other.example.com/?share_text=x'), 'untouched');
  assert.equal(fetched.length, 0);
});
console.log(`share: ${passed}/${passed} passed`);
