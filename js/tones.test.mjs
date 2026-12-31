// node js/tones.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assignTones, setPeople, toneOf } from './tones.js';

const PEOPLE = ['Robin', 'Zora', 'Kasimir', 'Filippa', 'Juna', 'Mats', 'Lio'];

test('up to seven people never share a color', () => {
  assert.equal(new Set(assignTones(PEOPLE).values()).size, 7);
});

test('who joins later changes nobody else\'s color', () => {
  const before = assignTones(PEOPLE.slice(0, 4));
  const after = assignTones(PEOPLE);
  for (const [name, tone] of before) assert.equal(after.get(name), tone);
});

test('more than seven: every color twice before any is used three times', () => {
  const names = Array.from({ length: 14 }, (_, i) => `Person ${i}`);
  const used = Array(7).fill(0);
  for (const tone of assignTones(names).values()) used[tone] += 1;
  assert.deepEqual(used, Array(7).fill(2));
});

test('a name nobody knows yet still gets a color', () => {
  setPeople([]);
  assert.match(toneOf('Zora'), /^tone-[0-6]$/);
  assert.match(toneOf(''), /^tone-[0-6]$/);
});
