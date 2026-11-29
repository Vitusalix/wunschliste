// Unit test for js/importprice.js. Run: node js/importprice.test.mjs
import assert from 'node:assert/strict';
import { extractPrice, tidyTitle } from './importprice.js';

const E = ' €';
const D = ' $';
const cases = [
  ['Kamera 1.299,90 €', 'Kamera', `1.299,90${E}`],
  ['Kamera 1299,90 €', 'Kamera', `1.299,90${E}`],
  ['Kamera 1.299 €', 'Kamera', `1.299${E}`],
  ['Kamera (1.299,90 €)', 'Kamera', `1.299,90${E}`],
  ['Kamera: 1.299,90 €', 'Kamera', `1.299,90${E}`],
  ['1.299,90 € Kamera', 'Kamera', `1.299,90${E}`],
  ['Kamera 1 299,90 €', 'Kamera', `1.299,90${E}`],
  ['Kamera 1.299,90 €', 'Kamera', `1.299,90${E}`],
  ['Fernseher 12.499,00 Euro', 'Fernseher', `12.499${E}`],
  ['Haus 100000000000 €', 'Haus', `100.000.000.000${E}`],
  ['Socken 12 €', 'Socken', `12${E}`],
  ['Socken 12,5 €', 'Socken', `12,50${E}`],
  ['Socken 12.50€', 'Socken', `12,50${E}`],
  ['Socken ca. 12 €', 'Socken', `12${E}`],
  ['Socken ca 12€', 'Socken', `12${E}`],
  ['Socken ~12 €', 'Socken', `12${E}`],
  ['Socken (ca. 12 €)', 'Socken', `12${E}`],
  ['Socken, 39,- €', 'Socken', `39${E}`],
  ['Socken € 20', 'Socken', `20${E}`],
  ['Socken EUR 20', 'Socken', `20${E}`],
  ['Socken 20 Euro', 'Socken', `20${E}`],
  ['Socken 20 Euros', 'Socken', `20${E}`],
  ['Socken 20 EUR, blau', 'Socken, blau', `20${E}`],
  ['Socken ab 20 €', 'Socken', 'ab 20 €'],
  ['Socken max. 50 €', 'Socken', 'max. 50 €'],
  ['Socken bis zu 50 €', 'Socken', 'bis zu 50 €'],
  ['Puzzle 20-30 €', 'Puzzle', '20-30 €'],
  ['Puzzle 20–30€', 'Puzzle', '20–30€'],
  ['Puzzle 20 bis 30 €', 'Puzzle', '20 bis 30 €'],
  ['Puzzle 20 € - 30 €', 'Puzzle', '20 € - 30 €'],
  ['Buch $25', 'Buch', `25${D}`],
  ['Buch 25$', 'Buch', `25${D}`],
  ['Buch 25 Dollar', 'Buch', `25${D}`],
  ['Buch 25 US-Dollar', 'Buch', `25${D}`],
  ['Buch US$ 1,299.90', 'Buch', `1.299,90${D}`],
  // Numbers that are not a price must stay in the name.
  ['LEGO 75313 - 20 €', 'LEGO 75313', `20${E}`],
  ['LEGO 75313-20 €', 'LEGO 75313', `20${E}`],
  ['Puzzle 1000 Teile 20 €', 'Puzzle 1000 Teile', `20${E}`],
  ['PS5 499 €', 'PS5', `499${E}`],
  ['iPhone 15 999 €', 'iPhone 15', `999${E}`],
  ['Labor 20 €', 'Labor', `20${E}`],
  ['Herab 20 €', 'Herab', `20${E}`],
  ['Reisebuch 20 Europa-Karten', 'Reisebuch 20 Europa-Karten', null],
  ['Puzzle 1000 Teile', 'Puzzle 1000 Teile', null],
  ['Nur ein Wunsch', 'Nur ein Wunsch', null],
  ['20 € Gutschein', 'Gutschein', `20${E}`],
  ['', '', null],
];
let passed = 0;
const failed = [];
for (const [line, title, price] of cases) {
  const got = extractPrice(line);
  if (tidyTitle(got.rest) === title && got.price === price) passed += 1;
  else failed.push(`${JSON.stringify(line)}: ${JSON.stringify(tidyTitle(got.rest))} / ${JSON.stringify(got.price)}`);
}
assert.equal(failed.length, 0, `\n${failed.join('\n')}\n`);
console.log(`import price: ${passed}/${cases.length} passed`);
