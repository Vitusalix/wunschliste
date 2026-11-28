// Unit test for js/price.js. Run: node js/price.test.mjs
import assert from 'node:assert/strict';
import { formatPrice, detectCurrency } from './price.js';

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
passed += 2;
console.log(`price: ${passed}/${passed} passed`);
