// Test for js/reportrules.js: what feedback and error reports may carry. Run: node js/reportrules.test.mjs
import assert from 'node:assert/strict';
import { pageKind, deviceLabel, cleanMessage, placeOf, foreign, serverReport } from './reportrules.js';

let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log(`ok  ${name}`); };
const ID = '3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b';
const SB = 'https://x.supabase.co';

test('the page is only its kind: never whose list, never a code', () => {
  assert.equal(pageKind('', 'me1'), 'home');
  assert.equal(pageKind('#/', 'me1'), 'home');
  assert.equal(pageKind('#/dm/abc', 'me1'), 'chat'); // never with whom
  assert.equal(pageKind(`#/p/${ID}`, 'me1'), 'list');
  assert.equal(pageKind(`#/p/${ID}/chat`, 'me1'), 'chat');
  assert.equal(pageKind('#/p/me1', 'me1'), 'me');
  assert.equal(pageKind('#/p/me1/chat', 'me1'), 'me');
  assert.equal(pageKind('#/me'), 'me');
  assert.equal(pageKind('#k=K7QM-2XTR-9HBW'), 'start');
  assert.equal(pageKind('#g=ABCD-EFGH-2345-6789'), 'start');
  assert.equal(pageKind('#/hilfe'), 'help');
  assert.equal(pageKind('#/geld'), 'money');
  assert.equal(pageKind('#/termine'), 'dates');
  assert.equal(pageKind('#/somewhere/else'), 'other');
  for (const hash of [`#/p/${ID}`, `#/p/${ID}/chat`, '#k=K7QM-2XTR-9HBW']) assert.match(pageKind(hash), /^[a-z]{1,20}$/);
});

test('the device is system and browser only', () => {
  const pixel = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.135 Mobile Safari/537.36';
  assert.equal(deviceLabel(pixel), 'Android Chrome 131');
  assert.equal(deviceLabel(pixel, true), 'Android Chrome 131 (App)');
  assert.equal(deviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'), 'iOS Safari 18');
  assert.equal(deviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0'), 'Windows Edge 131');
  assert.equal(deviceLabel('Mozilla/5.0 (Windows NT 10.0; rv:133.0) Gecko/20100101 Firefox/133.0'), 'Windows Firefox 133');
  assert.equal(deviceLabel(''), 'other browser');
  assert.ok(deviceLabel('x'.repeat(500)).length <= 60);
});

test('messages lose everything somebody typed or saw', () => {
  assert.equal(cleanMessage("Cannot read properties of undefined (reading 'title')"), "Cannot read properties of undefined (reading 'title')");
  assert.equal(cleanMessage('Unexpected token \'L\', "Lego Zug" is not valid JSON'), 'Unexpected token …, … is not valid JSON');
  assert.equal(cleanMessage(`invalid input syntax for type uuid: "${ID}"`), 'invalid input syntax for type uuid: …');
  assert.equal(cleanMessage(`row ${ID} gone`), 'row <id> gone');
  assert.equal(cleanMessage('mail to oma@example.org failed'), 'mail to <mail> failed');
  assert.equal(cleanMessage('load https://shop.example/teddy?id=5 failed'), 'load <url> failed');
  assert.equal(cleanMessage('order 123456 for 12 €'), 'order # for 12 €');
  assert.equal(cleanMessage('Name „Puppenhaus“ und ‚Ball‘ und «Rad»'), 'Name … und … und …');
  assert.equal(cleanMessage(null), '');
  assert.ok(cleanMessage('x'.repeat(500)).length <= 200);
});

test('the place is the own file and line, others only host and file', () => {
  const base = 'https://vitusalix.github.io/wunschliste/';
  const stack = `TypeError: x\n    at f (https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm:7:100)\n    at g (${base}js/store.js?v=2:120:7)`;
  assert.equal(placeOf(stack, base), 'js/store.js:120');
  assert.equal(placeOf('at f (https://cdn.jsdelivr.net/npm/x/+esm:7:100)', base), 'cdn.jsdelivr.net/+esm:7');
  assert.equal(placeOf('', base, `${base}js/app.js`, 33), 'js/app.js:33');
  const local = 'http://127.0.0.1:8765/';
  assert.equal(placeOf(`TypeError: x
    at get message (<anonymous>:1:70)
    at friendlyError (${local}js/ui.js:246:22)`, local), 'js/ui.js:246');
  assert.equal(placeOf(`f@${local}js/ui.js:12:5
g@${local}js/app.js:3:1`, local), 'js/ui.js:12'); // Firefox and Safari
  assert.equal(placeOf(`at x (http://other.example:8080/lib/a.js:9:1)`, local), 'other.example:8080/a.js:9');
  assert.equal(placeOf('', base), 'unknown');
  const ext = placeOf('at x (chrome-extension://abcdefghijklmnopabcdefghijklmnop/content.js:1:2)', base);
  assert.ok(foreign(ext), ext);
  assert.ok(!foreign('js/store.js:120'));
  assert.ok(foreign('unknown'));
});

test('server calls about gifts say only "gift action"; expected refusals are no error', () => {
  for (const path of ['/rest/v1/reservations?wish_id=eq.1', '/rest/v1/messages', '/rest/v1/rpc/gift_buy', '/rest/v1/rpc/pot_list',
    '/rest/v1/rpc/set_gifted', '/rest/v1/rpc/share_join', '/rest/v1/ideas']) {
    const r = serverReport(SB + path, 'POST', 500, { code: '42883', message: 'function "x" does not exist' });
    assert.deepEqual(r, { place: 'gift action', secret: true, message: 'HTTP 500' }, path);
  }
  assert.deepEqual(serverReport(`${SB}/functions/v1/notify`, 'POST', 500, {}), { place: 'gift action', secret: true, message: 'HTTP 500' });
  assert.deepEqual(serverReport(`${SB}/rest/v1/wishes?id=eq.${ID}`, 'patch', 400, { code: 'PGRST204', message: "Could not find the 'prize' column of 'wishes'" }),
    { place: 'PATCH wishes', secret: false, message: 'HTTP 400 PGRST204 Could not find the … column of …' });
  assert.deepEqual(serverReport(`${SB}/rest/v1/rpc/admin_people`, 'POST', 500, { code: 'XX000', message: `bad ${ID}` }),
    { place: 'rpc admin_people', secret: false, message: 'HTTP 500 XX000 bad <id>' });
  assert.deepEqual(serverReport(`${SB}/functions/v1/mail`, 'POST', 502, { error: 'not sent' }),
    { place: 'function mail', secret: false, message: 'HTTP 502 not sent' });
  assert.equal(serverReport(`${SB}/functions/v1/mail`, 'POST', 429, { error: 'too many' }), null);
  assert.equal(serverReport(`${SB}/rest/v1/rpc/mail_confirm`, 'POST', 400, { code: 'P0001', message: 'unknown person' }), null);
  assert.equal(serverReport(`${SB}/rest/v1/wishes`, 'POST', 409, { code: '23505' }), null);
  assert.equal(serverReport(`${SB}/rest/v1/rpc/report_error`, 'POST', 500, {}), null);
  assert.equal(serverReport(`${SB}/rest/v1/wishes`, 'GET', 200, null), null);
  assert.equal(serverReport(`${SB}/storage/v1/object/wish-images/a.jpg`, 'GET', 400, {}), null);
  assert.deepEqual(serverReport(`${SB}/storage/v1/object/wish-images/a.jpg`, 'GET', 503, {}), { place: 'storage', secret: false, message: 'HTTP 503' });
  assert.equal(serverReport('not a url', 'GET', 500, {}), null);
});

console.log(`\n${passed} tests passed`);
