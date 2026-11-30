// Unit test for js/share.js and for the share part of sw.js. Run: node js/share.test.mjs
// Every text in here is invented.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { readShare, SHARE_KEYS } from './share.js';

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
  assert.deepEqual(read({ url: ONE }), { url: ONE, title: '' });
  assert.deepEqual(read({ text: ONE }), { url: ONE, title: '' });
});
await test('text around a single link is kept as its name', () => {
  assert.deepEqual(read({ text: `Teekanne aus Glas ${ONE}` }), { url: ONE, title: 'Teekanne aus Glas' });
  assert.deepEqual(read({ text: `Schau mal: ${ONE} die ist toll` }), { url: ONE, title: 'Schau mal: die ist toll' });
});
await test('title, text and link of a shop say the same only once', () => {
  assert.deepEqual(read({ title: 'Teekanne aus Glas', text: `Teekanne aus Glas ${ONE}`, url: ONE }), { url: ONE, title: 'Teekanne aus Glas' });
});
await test('a page shared by the browser (name and link in two fields) is one wish, a note with a body of two lines is not', () => {
  assert.deepEqual(read({ title: 'Teekanne', url: ONE }), { url: ONE, title: 'Teekanne' });
  assert.deepEqual(read({ text: `Teekanne\n${ONE}` }), { list: `Teekanne\n${ONE}` });
  assert.deepEqual(read({ text: 'Teekanne\nDecke' }), { list: 'Teekanne\nDecke' });
  assert.deepEqual(read({ title: 'Wunschliste', text: `Teekanne ${ONE}` }), { list: `Wunschliste\nTeekanne ${ONE}` });
});
await test('a long text around one link goes to the import instead of being cut', () => {
  const long = `Das ist eine wirklich sehr ausführliche Beschreibung, die nicht in einen Namen passt ${ONE}`;
  assert.deepEqual(read({ text: long }), { list: long });
});
await test('text without a link: short as a name, long to the import, nothing for nothing', () => {
  assert.deepEqual(read({ text: 'Teekanne' }), { title: 'Teekanne' });
  const long = 'Wort '.repeat(40).trim();
  assert.deepEqual(read({ text: long }), { list: long });
  for (const none of [{}, { text: '  ' }, { title: '', text: '', url: '' }, { text: null }]) assert.equal(read(none), null);
});
await test('no text gets lost in any combination', () => {
  let seed = 3;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  const word = () => ['Kissen', 'Decke', 'blau', 'Größe', 'XL', ONE, TWO, 'weich'][rnd(8)];
  for (let i = 0; i < 2000; i += 1) {
    const part = () => Array.from({ length: rnd(4) }, () => Array.from({ length: 1 + rnd(6) }, word).join(' ')).join(['\n', '\r\n', ' '][rnd(3)]);
    const shared = { title: part(), text: part(), url: rnd(3) ? '' : ONE };
    const result = read(shared);
    const said = JSON.stringify(result ?? '');
    for (const token of `${shared.title} ${shared.text} ${shared.url}`.split(/\s+/).filter((t) => t.length > 1)) {
      assert.ok(said.includes(token), `${JSON.stringify(shared)} -> ${said} lost ${token}`);
    }
  }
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
