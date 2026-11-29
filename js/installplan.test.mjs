// Unit test for js/installplan.js. Run: node js/installplan.test.mjs
import assert from 'node:assert/strict';
import { browserKind, afterInvite, shouldOffer, screenFor, afterAsking, WAIT_SECONDS } from './installplan.js';
import { inviteText } from './invitetext.js';
import { stepsFor } from './views/installsteps.js';

let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log(`ok  ${name}`); };
const CHROME = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const kind = (ua, extra = {}) => browserKind({ ua, ...extra });

test('Android: Chrome and its relatives', () => {
  assert.equal(kind(CHROME), 'chrome');
  assert.equal(kind(`${CHROME} EdgA/158.0.0.0`), 'chrome');
  assert.equal(kind(`${CHROME} OPR/90.0`), 'chrome');
});
test('Android: Samsung and Firefox', () => {
  assert.equal(kind('Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36'), 'samsung');
  assert.equal(kind('Mozilla/5.0 (Android 16; Mobile; rv:147.0) Gecko/147.0 Firefox/147.0'), 'firefox');
});
test('Android: window inside another app', () => {
  assert.equal(kind('Mozilla/5.0 (Linux; Android 16; Pixel 9 Build/X; wv) AppleWebKit/537.36 Version/4.0 Chrome/158.0.0.0 Mobile Safari/537.36'), 'android-inapp');
  assert.equal(kind(`${CHROME} [FBAN/EMA;FBAV/400]`), 'android-inapp');
});
test('iPhone and iPad', () => {
  assert.equal(kind(`${IPHONE} Version/18.6 Mobile/15E148 Safari/604.1`), 'ios');
  assert.equal(kind(`${IPHONE} CriOS/158.0.0.0 Mobile/15E148 Safari/604.1`), 'ios');
  assert.equal(kind(`${IPHONE} Mobile/15E148`), 'ios-inapp');
  assert.equal(kind(`${IPHONE} Mobile/15E148 Safari/604.1 Instagram 300`), 'ios-inapp');
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
  assert.equal(kind(mac, { platform: 'MacIntel', touchPoints: 5 }), 'ios');
  assert.equal(kind(mac, { platform: 'MacIntel', touchPoints: 0 }), 'desktop');
});
test('computer', () => {
  assert.equal(kind('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36'), 'desktop');
  assert.equal(browserKind(), 'desktop');
});
test('an invite asks once, a decision stays', () => {
  assert.equal(afterInvite(''), 'pending');
  assert.equal(afterInvite('pending'), 'pending');
  assert.equal(afterInvite('later'), 'later');
  assert.equal(afterInvite('done'), 'done');
});
test('the page opens by itself only when pending, on a phone, outside the app', () => {
  assert.equal(shouldOffer({ choice: 'pending', standalone: false, kind: 'chrome' }), true);
  assert.equal(shouldOffer({ choice: 'pending', standalone: false, kind: 'ios' }), true);
  assert.equal(shouldOffer({ choice: 'pending', standalone: true, kind: 'chrome' }), false);
  assert.equal(shouldOffer({ choice: 'pending', standalone: false, kind: 'desktop' }), false);
  for (const choice of ['', 'later', 'done']) assert.equal(shouldOffer({ choice, standalone: false, kind: 'chrome' }), false);
});
test('inside the app nothing is offered', () => {
  for (const step of ['start', 'going', 'manual', 'done']) {
    assert.equal(screenFor({ standalone: true, step, offer: true, canOffer: true, waited: 0 }), 'inside');
  }
});
test('waiting ends with the offer, or with the drawn steps', () => {
  const going = { standalone: false, step: 'going', offer: false, canOffer: true, waited: 0 };
  assert.equal(screenFor(going), 'wait');
  assert.equal(screenFor({ ...going, waited: WAIT_SECONDS - 1 }), 'wait');
  assert.equal(screenFor({ ...going, waited: WAIT_SECONDS }), 'manual');
  assert.equal(screenFor({ ...going, offer: true }), 'ready');
});
test('a browser that never makes an offer shows the drawn steps at once', () => {
  assert.equal(screenFor({ standalone: false, step: 'going', offer: false, canOffer: false, waited: 0 }), 'manual');
});
test('an offer that comes late does not take the drawn steps away', () => {
  assert.equal(screenFor({ standalone: false, step: 'manual', offer: true, canOffer: true, waited: 0 }), 'manual');
});
test('after the browser dialog', () => {
  assert.equal(afterAsking('accepted'), 'installing');
  assert.equal(afterAsking('dismissed'), 'dismissed');
  assert.equal(afterAsking(null), 'manual');
});

// The same way js/supa.js takes the code out of whatever was pasted.
const codeIn = (text) => text.match(/[#&?]k=([A-Za-z0-9-]+)/)[1].toUpperCase().replace(/[^A-Z0-9]/g, '');
const LINK = 'https://example.org/wunschliste/#k=K7QM-2XTR-9HBW';
test('the message keeps the link at the very end', () => {
  const text = inviteText('Mia', LINK);
  assert.ok(text.startsWith('Hallo Mia!'));
  assert.ok(text.endsWith(LINK));
  assert.equal(text.split(LINK).length, 2);
});
test('the whole message pasted into the sign-in field still gives the right code', () => {
  const text = inviteText('Mia', LINK);
  assert.equal(codeIn(text), 'K7QM2XTR9HBW');
  assert.equal(codeIn(text.replace(/\n/g, '')), 'K7QM2XTR9HBW'); // one-line fields drop the line breaks
});
test('the message names the button exactly as it is written on the page', () => {
  assert.ok(inviteText('Mia', LINK).includes('„App installieren“'));
});

// Whoever pastes a copied message into an address bar searches for it, code included. No step may ask for that.
const KINDS = ['chrome', 'samsung', 'firefox', 'ios', 'android-inapp', 'ios-inapp', 'desktop'];
const all = KINDS.flatMap((k) => [true, false].map((canCopy) => ({ k, canCopy, ...stepsFor(k, { canCopy }) })));
test('no step leads to an address bar or a search', () => {
  for (const { k, note = '', steps } of all) {
    for (const text of [note, ...steps.map((s) => s.text)]) assert.ok(!/adresszeile|adresse|zeile ganz oben|suche|eintippen/i.test(text), `${k}: ${text}`);
    for (const { hint = '' } of steps) if (/adresszeile|suche/i.test(hint)) assert.match(hint, /^Bitte nur in dieses Feld, nicht /);
  }
});
test('whoever pastes is told exactly where, and warned', () => {
  for (const { k, steps } of all) {
    for (const s of steps.filter((x) => /„Einfügen“|„Einsetzen“/.test(x.text))) {
      assert.ok(s.text.includes('in das Feld „Dein Link oder Code“'), k);
      assert.ok(s.hint?.includes('nicht oben in die Adresszeile'), k);
    }
  }
});
test('no step sends a link from one browser to another by hand', () => {
  for (const { k, steps } of all) for (const s of steps) assert.ok(!/öffne (chrome|safari|den link)|link .*lieber in/i.test(`${s.text} ${s.hint || ''}`), `${k}: ${s.text}`);
});
test('inside another app: the copy button only with a known code, otherwise the message by hand', () => {
  for (const k of ['android-inapp', 'ios-inapp']) {
    assert.equal(stepsFor(k, { canCopy: true }).steps.filter((s) => s.copy).length, 1);
    assert.ok(!stepsFor(k, { canCopy: true }).steps.some((s) => s.text.includes('„Kopieren“')));
    assert.equal(stepsFor(k, { canCopy: false }).steps.filter((s) => s.copy).length, 0);
    assert.ok(stepsFor(k, { canCopy: false }).steps.some((s) => s.text.includes('„Kopieren“')));
  }
});
console.log(`install: ${passed}/${passed} passed`);
