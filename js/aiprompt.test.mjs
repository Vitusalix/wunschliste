// Test: node js/aiprompt.test.mjs   Every list in here is invented.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AI_PROMPT, aiPrompt, exampleLines } from './aiprompt.js';
import { readList } from './importlist.js';
import { formatPrice } from './price.js';

// preview.js cannot be loaded without a browser, its findUrl is taken from the file so that both stay the same.
const source = readFileSync(new URL('./preview.js', import.meta.url), 'utf8').match(/export (function findUrl[\s\S]*?\n})/)[1];
const findUrl = new Function(`${source}; return findUrl;`)();
const read = (lines) => readList(lines, findUrl).map((i) => ({ title: i.title, price: (formatPrice(i.price) || i.price)?.replace(/\s/g, ' ') ?? null, url: i.url,
  note: i.note, checked: i.checked }));

let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log(`ok  ${name}`); };

test('German unless English was chosen', () => {
  assert.equal(aiPrompt('en'), AI_PROMPT.en);
  for (const lang of ['de', undefined, null, 'fr']) assert.equal(aiPrompt(lang), AI_PROMPT.de);
});
test('both say: one question at a time, no personal data, no made-up links, only the list', () => {
  assert.match(AI_PROMPT.de, /eine auf einmal/);
  assert.match(AI_PROMPT.de, /persönlichen Daten/);
  assert.match(AI_PROMPT.de, /erfinde keine Links/);
  assert.match(AI_PROMPT.de, /nur die fertige Liste/);
  assert.match(AI_PROMPT.en, /one at a time/);
  assert.match(AI_PROMPT.en, /personal data/);
  assert.match(AI_PROMPT.en, /never make up links/);
  assert.match(AI_PROMPT.en, /only the finished list/);
});
const expected = {
  de: [{ title: 'Wanderjacke', price: '90 €', url: 'https://www.beispiel-shop.de/wanderjacke', note: 'Größe M, am liebsten in Dunkelgrün', checked: true },
    { title: 'Kochbuch mit Suppen', price: '20 €', url: null, note: '', checked: true }],
  en: [{ title: 'Hiking jacket', price: '90 €', url: 'https://www.example-shop.com/hiking-jacket', note: 'size M, preferably dark green', checked: true },
    { title: 'Soup cookbook', price: '20 €', url: null, note: '', checked: true }],
};
test('the example in each prompt comes out exactly right', () => {
  for (const lang of ['de', 'en']) assert.deepEqual(read(exampleLines(AI_PROMPT[lang])), expected[lang], lang);
});
test('chatter around the list is not ticked, the wishes are', () => {
  const answer = ['Hier ist deine fertige Liste:', '', ...exampleLines(AI_PROMPT.de), '- [ ] Teesieb', '', 'Viel Spaß beim Wünschen! 🎄'];
  const got = read(answer);
  assert.deepEqual(got.filter((i) => i.checked).map((i) => i.title), ['Wanderjacke', 'Kochbuch mit Suppen', 'Teesieb']);
  assert.deepEqual(got.filter((i) => !i.checked).map((i) => i.title), ['Hier ist deine fertige Liste', 'Viel Spaß beim Wünschen! 🎄']);
});
test('small slips of an assistant still work: a markdown link, no price, other price words', () => {
  const got = read(['- [ ] [Wanderjacke](https://www.beispiel-shop.de/wanderjacke) – ca. 90 €', '- [ ] Mütze – about 18 €',
    '- [ ] Socks – around 12 €', '  Note: wool', '- [ ] Schal – ab 20 €', '- [ ] Buch']);
  assert.deepEqual(got, [
    { title: 'Wanderjacke', price: '90 €', url: 'https://www.beispiel-shop.de/wanderjacke', note: '', checked: true },
    { title: 'Mütze', price: '18 €', url: null, note: '', checked: true },
    { title: 'Socks', price: '12 €', url: null, note: 'wool', checked: true },
    { title: 'Schal', price: 'ab 20 €', url: null, note: '', checked: true },
    { title: 'Buch', price: null, url: null, note: '', checked: true },
  ]);
});
console.log(`\n${passed} passed`);
