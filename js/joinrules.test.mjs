// Unit test for js/joinrules.js. Run: node js/joinrules.test.mjs
// Every code and name in here is invented.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { makeCode, fingerprint, bare, dashed, groupCodeIn, typedGroupCode, tidyName, sounds, lookAlikes, alreadyIn, freePeople, withAccepted, timeLeft,
  groupInviteText, letMeInText, joinError, LINK_GROUPS, PERSONAL_GROUPS } from './joinrules.js';
import { isPersonal } from './ownlink.js';

let passed = 0;
const test = async (name, fn) => { await fn(); passed += 1; console.log(`ok  ${name}`); };
const APP = 'https://vitusalix.github.io/wunschliste/';
const CODE = 'K7QM-2XTR-9HBW-4ZNP';

await test('codes are as long as they should be and hold no look-alikes', () => {
  for (let i = 0; i < 500; i += 1) {
    assert.match(makeCode(randomBytes(LINK_GROUPS * 4)), /^([A-HJ-NP-Z2-9]{4}-){3}[A-HJ-NP-Z2-9]{4}$/);
    assert.match(makeCode(randomBytes(PERSONAL_GROUPS * 4)), /^([A-HJ-NP-Z2-9]{4}-){2}[A-HJ-NP-Z2-9]{4}$/);
  }
  const letters = new Set(makeCode(Uint8Array.from({ length: 256 }, (_, i) => i)).replace(/-/g, ''));
  assert.equal(letters.size, 32);
  for (const letter of 'IO01') assert.equal(letters.has(letter), false);
});
await test('every letter is equally likely', () => {
  const count = {};
  for (const letter of makeCode(Uint8Array.from({ length: 256 }, (_, i) => i)).replace(/-/g, '')) count[letter] = (count[letter] || 0) + 1;
  assert.deepEqual([...new Set(Object.values(count))], [8]);
});
await test('the fingerprint is the one of the server: capitals, no dashes', async () => {
  const want = createHash('sha256').update('K7QM2XTR9HBW4ZNP').digest('hex');
  for (const text of [CODE, CODE.toLowerCase(), bare(CODE), ' K7QM 2XTR 9HBW 4ZNP ']) assert.equal(await fingerprint(text), want);
  assert.match(await fingerprint('x'), /^[0-9a-f]{64}$/);
});
await test('the code in a link', () => {
  for (const text of [`${APP}#g=${CODE}`, `#g=${CODE}`, `${APP}?as=mia#g=${CODE.toLowerCase()}`, `${APP}#/me&g=${bare(CODE)}`, groupInviteText(`${APP}#g=${CODE}`), `${APP}#g=${CODE}\n`]) assert.equal(groupCodeIn(text), bare(CODE), text);
  for (const text of ['', null, `${APP}#k=K7QM-2XTR-9HBW`, `${APP}#g=K7QM-2XTR-9HBW`, `${APP}#g=`, `${APP}#/me`, `${APP}#gg=${CODE}`, CODE, `${APP}#g=${CODE}-ABCD`]) assert.equal(groupCodeIn(text), '', text);
});
await test('typed into the sign-in field: link, message or the code alone, never a personal one', () => {
  for (const text of [`${APP}#g=${CODE}`, groupInviteText(`${APP}#g=${CODE}`), CODE, bare(CODE).toLowerCase(), ' K7QM 2XTR 9HBW 4ZNP ']) assert.equal(typedGroupCode(text), bare(CODE), text);
  for (const text of ['', 'K7QM-2XTR-9HBW', `${APP}#k=K7QM-2XTR-9HBW`, 'k=K7QM-2XTR-9HBWABC', 'Hallo Tante Erna']) assert.equal(typedGroupCode(text), '', text);
});
await test('the invitation link is kept out of wishes, drafts, chat, imports and shop lookups', () => {
  const yes = (text, where) => assert.equal(isPersonal(text, where), true, text);
  const no = (text, where) => assert.equal(isPersonal(text, where), false, text);
  for (const text of [`${APP}#g=${CODE}`, `${APP}#g=${bare(CODE)}`, `${APP}#g=${CODE.toLowerCase()}`, `${APP}?g=${CODE}`, groupInviteText(`${APP}#g=${CODE}`),
    `http://localhost:8765/#g=${CODE}`, `https://www.google.com/url?q=${encodeURIComponent(`${APP}#g=${CODE}`)}`, `${APP}?share_text=${encodeURIComponent(encodeURIComponent(`${APP}#g=${CODE}`))}`,
    `${APP}#/me&g=${CODE}`, `${APP}#g=K7QM-​2XTR-9HBW-4ZNP`]) yes(text);
  for (const text of [`https://shop.example.com/?g=${CODE}`, 'https://shop.example.com/#g=damen', `${APP}#g=`, `${APP}#g=K7QM-2XTR`, CODE, 'Gutschein K7QM-2XTR-9HBW-4ZNP', `https://shop.example.com/#g=${CODE}ABC`]) no(text);
  for (const text of [CODE, bare(CODE), 'k7qm 2xtr 9hbw 4znp', `Code: ${CODE}`]) yes(text, { codes: [bare(CODE)] });
});
await test('names', () => {
  assert.equal(tidyName('  Nina \n Maria '), 'Nina Maria');
  assert.equal(tidyName(null), '');
  for (const [a, b] of [['Nina', 'nina'], ['Nina', ' NINA '], ['Nina', 'Nina Maria'], ['Müller', 'Mueller'], ['Jörg', 'Joerg'], ['Jörg', 'Jorg'], ['André', 'Andre'], ['Moni', 'Monika'],
    ['Katrin', 'Kathrin'], ['Vitus', 'Vitos'], ['Anna-Lena', 'Anna Lena'], ['Strauß', 'Strauss'], ['Oma Erna', 'Oma'], ['Lukas', 'Lucas']]) {
    assert.equal(sounds(a, b), true, `${a} / ${b}`);
    assert.equal(sounds(b, a), true, `${b} / ${a}`);
  }
  for (const [a, b] of [['Nina', 'Tom'], ['Tim', 'Tom'], ['Ida', 'Eva'], ['Opa', 'Oma'], ['Al', 'Alma'], ['', ''], ['Nina', ''], ['🎄', '🎁'], ['Anna', 'Hans'], ['Lena', 'Lukas']]) {
    assert.equal(sounds(a, b), false, `${a} / ${b}`);
    assert.equal(sounds(b, a), false, `${b} / ${a}`);
  }
});
const people = [
  { id: '1', display_name: 'Vitus', devices: 2, has_link: true, is_admin: true }, { id: '2', display_name: 'Nina', devices: 0, has_link: false, is_admin: false },
  { id: '3', display_name: 'Erna', devices: 0, has_link: true, is_admin: false }, { id: '4', display_name: 'Otto', devices: 0, has_link: false, is_admin: false },
  { id: '5', display_name: 'Lena', devices: 1, has_link: false, is_admin: false }, { id: '6', display_name: 'Chef', devices: 0, has_link: false, is_admin: true },
  { id: '7', display_name: 'Fremd', devices: 0, has_link: false, is_admin: false }];
await test('a warning for everybody who is in already or has a link', () => {
  assert.deepEqual(lookAlikes('vitus', people).map((p) => p.id), ['1']);
  assert.deepEqual(lookAlikes('Vitus Handy 2', people).map((p) => p.id), ['1']);
  assert.deepEqual(lookAlikes('Erna', people).map((p) => p.id), ['3']);
  assert.deepEqual(lookAlikes('Lena', people).map((p) => p.id), ['5']);
  assert.deepEqual(lookAlikes('Nina', people), []);
  assert.deepEqual(lookAlikes('Zoe', people), []);
});
await test('nicknames: the admin is asked about everybody who is in or has a link, whatever the name is', () => {
  assert.deepEqual(lookAlikes('Mama', people), []);
  assert.deepEqual(alreadyIn(people, '1').map((p) => p.id), ['3', '5']);
  assert.deepEqual(alreadyIn(people, '5').map((p) => p.id), ['1', '3']);
  assert.deepEqual(alreadyIn([people[0], people[1]], '1'), []);
  assert.deepEqual(alreadyIn(withAccepted(people, [{ id: 'r', person: '2' }]), '1').map((p) => p.id), ['2', '3', '5']);
});
await test('who somebody new can be: the server refuses everybody else', () => {
  const members = ['1', '2', '3', '4', '5', '6'];
  assert.deepEqual(freePeople('Otto', people, members).map((p) => p.id), ['4', '2']);
  assert.deepEqual(freePeople('Zoe', people, members).map((p) => p.id), ['2', '4']);
  assert.deepEqual(freePeople('Nina', people, []), []);
});
await test('who was accepted but has not fetched the link yet is not free any more, and is warned about', () => {
  const now = withAccepted(people, [{ id: 'r', person: '2' }, { id: 's', person: null }]);
  assert.deepEqual(lookAlikes('Nina', now).map((p) => p.id), ['2']);
  assert.deepEqual(freePeople('Nina', now, ['2', '4']).map((p) => p.id), ['4']);
  assert.deepEqual(withAccepted(people, []), people);
  assert.equal(people[1].has_link, false);
});
await test('time left', () => {
  const at = (hours) => timeLeft(new Date(1e12 + hours * 3600000).toISOString(), 1e12);
  assert.deepEqual([at(168), at(167.9), at(48), at(47.9), at(24), at(23.9), at(2), at(1.9), at(1), at(0.9), at(0), at(-5)],
    ['gilt noch 7 Tage', 'gilt noch 6 Tage', 'gilt noch 2 Tage', 'gilt noch einen Tag', 'gilt noch einen Tag', 'gilt noch 23 Stunden', 'gilt noch 2 Stunden',
      'gilt noch eine Stunde', 'gilt noch eine Stunde', 'gilt noch weniger als eine Stunde', 'abgelaufen', 'abgelaufen']);
});
await test('texts: the link at the very end, no link in the note to the admin', () => {
  assert.ok(groupInviteText(`${APP}#g=${CODE}`).endsWith(`\n\n${APP}#g=${CODE}`));
  assert.equal(/#|http/.test(letMeInText('Nina')), false);
  assert.equal(isPersonal(letMeInText('Nina')), false);
});
await test('what the server refuses is said in words, everything else is left to others', () => {
  for (const msg of ['invalid link', 'bad name', 'already here', 'person taken', 'already answered', 'unknown request']) assert.ok(joinError(msg).length > 10, msg);
  for (const msg of ['invalid code', 'Failed to fetch', '', null, 'admin only']) assert.equal(joinError(msg), null, msg);
});
assert.equal(dashed('k7qm2xtr9hbw4znp'), CODE);
console.log(`${passed} tests passed`);
