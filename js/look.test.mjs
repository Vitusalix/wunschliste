// Unit test for js/look.js (a plain script, run here in a small fake window). Run: node js/look.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const SOURCE = fs.readFileSync(new URL('./look.js', import.meta.url), 'utf8');
let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log(`ok  ${name}`); };

// Runs look.js on a given day with what this device saved and how the phone is set; returns the page and the switch.
function start({ day = '2027-03-10T12:00:00', saved = null, phoneDark = false } = {}) {
  const store = new Map(saved ? [['wunschliste-look', JSON.stringify(saved)]] : []);
  const meta = { content: '' };
  const root = { dataset: {} };
  const Real = Date;
  const Fixed = class extends Real { constructor(...a) { super(...(a.length ? a : [day])); } static now() { return new Real(day).getTime(); } };
  const media = (q) => ({ matches: q.includes('dark') ? phoneDark : false, addEventListener() {} });
  const window = {
    Date: Fixed, Event: class { constructor(type) { this.type = type; } }, dispatchEvent() {}, matchMedia: media,
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) },
    document: { documentElement: root, querySelector: (s) => (s.includes('theme-color') ? meta : null) },
  };
  window.window = window;
  vm.runInNewContext(SOURCE, window);
  return { root, meta, look: window.wishlistLook, store };
}
const year = (day) => new Date(day).getFullYear();

test('without a choice: Edel, light or dark like the phone', () => {
  assert.equal(start().root.dataset.look, 'edel');
  assert.equal(start().root.dataset.mode, 'light');
  assert.equal(start({ phoneDark: true }).root.dataset.mode, 'dark');
  assert.equal(start().look.modeChoice(), 'auto');
});
test('1 to 26 December: Edel Weihnachten by itself, from the 27th Edel again', () => {
  assert.equal(start({ day: '2027-12-01T08:00:00' }).root.dataset.look, 'xmas');
  assert.equal(start({ day: '2027-12-26T20:00:00' }).root.dataset.look, 'xmas');
  assert.equal(start({ day: '2027-12-27T08:00:00' }).root.dataset.look, 'edel');
});
test('a phone that chose Neon this year gets Edel, also in December', () => {
  const day = '2026-12-10T12:00:00';
  const page = start({ day, saved: { look: 'neon', lookYear: year(day), mode: 'dark' } });
  assert.equal(page.root.dataset.look, 'edel');
  assert.equal(page.look.lookChoice(), 'edel');
  assert.equal(page.root.dataset.mode, 'dark');
});
test('a look chosen last year counts no longer', () => {
  const day = '2027-12-10T12:00:00';
  assert.equal(start({ day, saved: { look: 'edel', lookYear: 2026 } }).root.dataset.look, 'xmas');
});
test('the status bar gets the color of the head', () => {
  assert.equal(start().meta.content, '#fffdf8');
  assert.equal(start({ phoneDark: true }).meta.content, '#0f151f');
  assert.equal(start({ day: '2027-12-05T12:00:00' }).meta.content, '#6e1824');
  assert.equal(start({ day: '2027-12-05T12:00:00', phoneDark: true }).meta.content, '#561320');
});
test('choosing is saved on the device for this year', () => {
  const day = '2027-05-01T12:00:00';
  const page = start({ day });
  page.look.setLook('xmas');
  page.look.setMode('dark');
  assert.deepEqual(JSON.parse(page.store.get('wunschliste-look')), { look: 'xmas', lookYear: year(day), mode: 'dark' });
  assert.equal(page.root.dataset.look, 'xmas');
  assert.equal(page.root.dataset.mode, 'dark');
});

console.log(`${passed} passed`);
