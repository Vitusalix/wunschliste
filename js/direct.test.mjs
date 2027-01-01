// node js/direct.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partnerOf, between, threads, unreadFrom } from './direct.js';

const at = (min) => `2026-12-31T12:${String(min).padStart(2, '0')}:00.000+00:00`;
const rows = [
  { id: 'a', author_id: 'me', to_id: 'zora', created_at: at(1) },
  { id: 'b', author_id: 'zora', to_id: 'me', created_at: at(2) },
  { id: 'c', author_id: 'mats', to_id: 'me', created_at: at(3) },
  { id: 'd', author_id: 'me', to_id: 'me', created_at: at(4) },
  { id: 'e', author_id: 'zora', to_id: 'me', created_at: at(5) },
];

test('the other person, whoever wrote; to myself it is me', () => {
  assert.deepEqual(rows.map((m) => partnerOf(m, 'me')), ['zora', 'zora', 'mats', 'me', 'zora']);
});

test('one conversation holds only the messages of these two', () => {
  assert.deepEqual(between(rows, 'me', 'zora').map((m) => m.id), ['a', 'b', 'e']);
  assert.deepEqual(between(rows, 'me', 'me').map((m) => m.id), ['d']);
});

test('conversations, the newest first, each with its last message', () => {
  assert.deepEqual(threads(rows, 'me').map((x) => [x.id, x.last.id]), [['zora', 'e'], ['me', 'd'], ['mats', 'c']]);
  assert.deepEqual(threads([], 'me'), []);
});

test('unread: only what the other one wrote after I looked, never my own', () => {
  assert.equal(unreadFrom(rows, 'me', 'zora', at(2)), 1);
  assert.equal(unreadFrom(rows, 'me', 'zora', '1970-01-01'), 2);
  assert.equal(unreadFrom(rows, 'me', 'me', '1970-01-01'), 0);
});
