// Unit test for shopimage.ts. Run: node supabase/functions/link-preview/shopimage.test.mjs   (Node 24 runs the .ts file directly)
// Every page in here is invented, only the pattern is the one of the shop.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { amazonImage } from './shopimage.ts';

let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log(`ok  ${name}`); };
const HOST = 'www.amazon.de';
const PICTURE = 'https://m.media-amazon.com/images/I/51Beispiel._AC_SX679_.jpg';
const page = (address) => `<html><script>var data = {"a":1,"landingImageUrl":"${address}","b":"c"};</script></html>`;

test('the main picture of a page is found', () => {
  assert.equal(amazonImage(page(PICTURE), HOST), PICTURE);
  assert.equal(amazonImage(page(PICTURE).replace('":"https', '" : "https'), HOST), PICTURE);
});
test('it is found late in a big page', () => {
  assert.equal(amazonImage(`${'<div class="x">"\\</div>'.repeat(60_000)}${page(PICTURE)}`, HOST), PICTURE);
});
test('escaped slashes are read', () => {
  assert.equal(amazonImage(page(PICTURE.replaceAll('/', '\\/')), HOST), PICTURE);
});
test('every Amazon shop, with and without a name in front, whatever the letters', () => {
  for (const host of ['amazon.de', 'www.amazon.de', 'm.amazon.de', 'WWW.AMAZON.DE', 'www.amazon.com', 'www.amazon.co.uk', 'www.amazon.com.be', 'amazon.fr']) {
    assert.equal(amazonImage(page(PICTURE), host), PICTURE, host);
  }
});
test('no other shop', () => {
  for (const host of ['shop.example.com', 'notamazon.de', 'amazon.de.example.com', 'www.amazon.example.com', 'amazon.example', 'my-amazon.de', 'amazon', '']) {
    assert.equal(amazonImage(page(PICTURE), host), null, host);
  }
});
test('only pictures of products from the picture server of the shop', () => {
  for (const bad of ['https://example.com/images/I/a.jpg', 'http://m.media-amazon.com/images/I/a.jpg', 'https://m.media-amazon.com.example.com/images/I/a.jpg',
    'https://m.media-amazon.com:8443/images/I/a.jpg', 'https://example.com/?https://m.media-amazon.com/images/I/a.jpg',
    'https://m.media-amazon.com@example.com/images/I/a.jpg', 'https://m.media-amazon.com/images/G/03/no-image.gif',
    'https://m.media-amazon.com/images/I/../G/a.gif', 'javascript:alert(1)', 'data:image/png;base64,AAAA', '/images/I/a.jpg', 'Kein Bild', '']) {
    assert.equal(amazonImage(page(bad), HOST), null, bad);
  }
});
test('a broken or foreign entry does not hide the right one', () => {
  for (const bad of ['', 'Kein Bild', '\\x', 'https://example.com/a.jpg', 'x'.repeat(2000)]) {
    assert.equal(amazonImage(page(bad) + page(PICTURE), HOST), PICTURE, bad.slice(0, 20));
  }
});
test('the first right one wins', () => {
  assert.equal(amazonImage(page(PICTURE) + page(PICTURE.replace('51', '99')), HOST), PICTURE);
});
const BIG = PICTURE.replace('_AC_SX679_', '_AC_UF894,1000_QL80_');
const shown = (address) => `<img data-a-image-name="mainImage" data-a-hires="${address}" src="x">`;
test('the page names the same picture in big: that one is taken, wherever it stands', () => {
  assert.equal(amazonImage(shown(BIG) + page(PICTURE), HOST), BIG);
  assert.equal(amazonImage(page(PICTURE) + shown(BIG), HOST), BIG);
  assert.equal(amazonImage(page(PICTURE) + shown(BIG) + shown(BIG.replace('1000', '2000')), HOST), BIG);
});
test('another picture, a foreign address or a small preview picture is never taken as the big one', () => {
  for (const other of [BIG.replace('51Beispiel', '99Anderes'), BIG.replace('51Beispiel', '51BeispielX'), BIG.replace('m.media-amazon.com', 'example.com'),
    BIG.replace('https:', 'http:'), BIG.replace('/images/I/', '/images/G/'), '', 'kaputt']) {
    assert.equal(amazonImage(shown(other) + page(PICTURE), HOST), PICTURE, other);
    assert.equal(amazonImage(shown(other) + shown(BIG) + page(PICTURE), HOST), BIG, other);
  }
  assert.equal(amazonImage(`<img data-a-image-name="thumb" data-a-hires="${BIG}">${page(PICTURE)}`, HOST), PICTURE);
  assert.equal(amazonImage(`<img data-a-hires="${BIG}">${page(PICTURE)}`, HOST), PICTURE);
});
test('a big picture alone is not enough: only landingImageUrl says what the main picture is', () => {
  assert.equal(amazonImage(shown(BIG), HOST), null);
});
test('nothing in, nothing out', () => {
  for (const html of ['', '<html></html>', '"landingImageUrl":null', '"landingImageUrl":', '"landingImageUrl":"', `"landingImageUrl":"${PICTURE}`,
    `"landingImageUrl":"${PICTURE}\n"`, `"otherImageUrl":"${PICTURE}"`]) {
    assert.equal(amazonImage(html, HOST), null, html);
  }
});
test('a hostile page is read in no time', () => {
  const start = performance.now();
  for (const html of ['"landingImageUrl":"'.repeat(79_000), `"landingImageUrl"${' '.repeat(1_400_000)}`, '"'.repeat(1_500_000),
    `"landingImageUrl":"${'a'.repeat(1_400_000)}`, 'data-a-image-name="mainImage" '.repeat(48_000)]) assert.equal(amazonImage(html, HOST), null);
  assert.ok(performance.now() - start < 1000, `${performance.now() - start} ms`);
});
test('index.ts: what the shop names itself comes first, and a page that looks blocked gives no picture', () => {
  const source = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
  const picture = source.slice(source.indexOf('let image ='), source.indexOf('if (image)'));
  const order = ["'og:image'", 'product?.image', 'image_src', 'amazonImage('].map((part) => picture.indexOf(part));
  assert.ok(order.every((at, i) => at > (order[i - 1] ?? -1)), String(order));
  assert.match(picture, /\|\| \(looksBlocked \? null : amazonImage\(html, url\.hostname\)\);/);
});
console.log(`shopimage: ${passed}/${passed} passed`);
