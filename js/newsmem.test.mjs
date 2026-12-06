// node js/newsmem.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bannerNews, firstSeen, seenUpTo } from './newsmem.js';

const at = (min) => `2026-12-06T12:${String(min).padStart(2, '0')}:00.000+00:00`;
const news = [{ id: 'n3', created_at: at(30) }, { id: 'n2', created_at: at(20) }, { id: 'n1', created_at: at(10) }];

test('a new device counts all news that are there as seen: no old news as a banner', () => {
  assert.equal(firstSeen(news), at(30));
  assert.equal(bannerNews(news, firstSeen(news)), null);
  assert.equal(firstSeen([]), '');
});
test('the banner shows only the newest note after what was seen', () => {
  assert.equal(bannerNews(news, at(10)).id, 'n3');
  assert.equal(bannerNews(news, '').id, 'n3');
  assert.equal(bannerNews([], ''), null);
});
test('tapping away moves the memory to the newest note, also over older ones', () => {
  const seen = seenUpTo(news, at(10));
  assert.equal(seen, at(30));
  assert.equal(bannerNews(news, seen), null);
  assert.equal(bannerNews([{ id: 'n4', created_at: at(40) }, ...news], seen).id, 'n4');
});
test('a deleted newest note does not move the memory back', () => {
  assert.equal(seenUpTo(news.slice(1), at(30)), at(30));
  assert.equal(bannerNews(news.slice(1), at(30)), null);
});
