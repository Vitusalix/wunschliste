// Unit test for js/price.js. Run: node js/price.test.mjs
import assert from 'node:assert/strict';
import { formatPrice, detectCurrency, stripCurrency, shownPrice } from './price.js';

const NBSP = ' ';
const cases = [
  ['100000000000', 'EUR', `100.000.000.000${NBSP}€`],
  ['12.5', 'EUR', `12,50${NBSP}€`],
  ['25$', 'EUR', `25${NBSP}$`],
  ['1.234,56', 'EUR', `1.234,56${NBSP}€`],
  ['1,234.99', 'EUR', `1.234,99${NBSP}€`],
  ['ca. 39 €', 'USD', `39${NBSP}€`],
  ['80', 'USD', `80${NBSP}$`],
  ['49,99 Euro', 'EUR', `49,99${NBSP}€`],
  ['39,-', 'EUR', `39${NBSP}€`],
  ['39,- €', 'EUR', `39${NBSP}€`],
  ['49,99Euro', 'EUR', `49,99${NBSP}€`],
  [`1.299,90${NBSP}$`, 'EUR', `1.299,90${NBSP}$`],
  ['ab 20 €', 'EUR', null],
  ['max. 50 €', 'EUR', null],
  ['5 € pro Stück', 'EUR', null],
  ['2 x 25 €', 'EUR', null],
  ['20-30 €', 'EUR', null],
  ['ein paar Euro', 'EUR', null],
  ['', 'EUR', null],
];
let passed = 0;
for (const [input, fallback, expected] of cases) {
  assert.equal(formatPrice(input, fallback), expected, `formatPrice(${JSON.stringify(input)})`);
  passed += 1;
}
assert.equal(detectCurrency('10 dollar'), 'USD');
assert.equal(detectCurrency('10'), null);
// Tapping "$ Dollar" on a saved euro price must really change it.
assert.equal(formatPrice(stripCurrency(`39${NBSP}€`), 'USD'), `39${NBSP}$`);
assert.equal(stripCurrency('ab 20 Euro'), 'ab 20');
for (const [saved, shown] of [['25 €', 'ca. 25 €'], ['20-30 €', 'ca. 20-30 €'], ['ab 20 €', 'ab 20 €'],
  ['max. 60 Euro', 'max. 60 Euro'], ['ca. 10 €', 'ca. 10 €'], ['$ 5', 'ca. $ 5'], ['EUR 5', 'ca. EUR 5']]) {
  assert.equal(shownPrice(saved), shown);
  passed += 1;
}
passed += 4;
console.log(`price: ${passed}/${passed} passed`);
