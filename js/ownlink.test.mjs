// Unit test for js/ownlink.js. Run: node js/ownlink.test.mjs
// Every code in here is invented.
import assert from 'node:assert/strict';
import { isPersonal } from './ownlink.js';
import { inviteText } from './invitetext.js';

let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log(`ok  ${name}`); };
const APP = 'https://vitusalix.github.io/wunschliste/';
const CODE = 'K7QM-2XTR-9HBW';
const yes = (text, where) => assert.equal(isPersonal(text, where), true, text);
const no = (text, where) => assert.equal(isPersonal(text, where), false, text);

test('the link itself, with everything that can go wrong when copying', () => {
  for (const link of [`${APP}#k=${CODE}`, `${APP}#k=${CODE.replace(/-/g, '')}`, `${APP}#k=${CODE.toLowerCase()}`, `${APP}?k=${CODE}`,
    `vitusalix.github.io/wunschliste/#k=${CODE}`, `http://vitusalix.github.io/wunschliste#k=${CODE}`, `${APP}index.html#k=${CODE}`,
    `${APP}?as=mia#k=${CODE}`, `${APP}#/me&k=${CODE}`, `<${APP}#k=${CODE}>`, `${APP}#k=${CODE}.`, `(${APP}#k=${CODE})`, `${APP}#k=K7QM-​2XTR-9HBW`]) yes(link);
});
test('the whole message', () => {
  yes(inviteText('Mia', `${APP}#k=${CODE}`));
  yes(inviteText('Mia', `${APP}#k=${CODE}`).replace(/\n/g, ''));
  yes(`Schau mal: ${inviteText('Mia', `${APP}#k=${CODE}`)} Danke!`);
});
test('packed into another link, encoded once or twice', () => {
  const once = encodeURIComponent(`${APP}#k=${CODE}`);
  yes(`https://www.google.com/url?q=${once}&sa=D`);
  yes(`https://www.google.com/url?q=${encodeURIComponent(once)}`);
  yes(`${APP}?share_text=${once}`);
});
test('the same link somewhere else, e.g. while developing', () => {
  yes(`http://127.0.0.1:8765/#k=${CODE}`);
  yes(`http://localhost:8765/?as=t1#k=${CODE}`);
  yes('http://127.0.0.1:8765/#k=K7QM2XTR9HBW', { bases: ['127.0.0.1:8765'] });
});
test('only the code', () => {
  yes(CODE);
  yes(`Mein Code ist ${CODE}, bitte`);
  yes(`(${CODE})`);
  yes(`Code:${CODE}`);
  yes(`K7QM-2XTR-9HBW\nB4ZN-8WPC-3GDF`);
});
test('a code known on this device in any spelling', () => {
  const known = { codes: ['K7QM2XTR9HBW'] };
  for (const text of ['k7qm-2xtr-9hbw', 'K7QM 2XTR 9HBW', 'K7QM2XTR9HBW', 'Code k7qm2xtr9hbw!', 'https://shop.example.com/K7QM-2XTR-9HBW', 'K7QM–2XTR–9HBW']) yes(text, known);
  yes('KJQM-PXTR-WHBW', { codes: ['KJQM-PXTR-WHBW'] });
  no('K7QM2XTR9HB', known);
  no('irgendein anderer Text mit genug Zeichen', { codes: ['', null, 'abc'].map(String) });
});
test('shop links with k= are none', () => {
  for (const link of ['https://shop.example.com/s?k=kuscheldecke', 'https://www.example.de/s?k=lego+star+wars&ref=nb_sb_noss', 'https://shop.example.com/?k=K7QM-2XTR-9HBW',
    'https://shop.example.com/?a=1&k=K7QM2XTR9HBW', 'https://shop.example.com/#k=kuscheldecke', 'https://shop.example.com/#k=K7QM2XTR9HBW', 'https://shop.example.com/#kk=K7QM-2XTR-9HBW',
    'https://shop.example.com/p/K7QM-2XTR-9HBW', 'https://shop.example.com/p/B0C1-2XTR-9HBW?th=1', 'https://shop.example.com/#top', 'https://shop.example.com/#k=K7QM-2XTR-9HBW-2222x'.replace('-2222x', 'XYZ')]) no(link);
});
test('our own address without a code is none', () => {
  for (const link of [APP, `${APP}#/me`, `${APP}#/p/1234-abcd/chat`, `${APP}?as=mia`, `${APP}#k=`, `${APP}#k=kurz`, `${APP} und danach k=K7QM2XTR9HBW`]) no(link);
});
test('ordinary texts and numbers are none', () => {
  for (const text of ['', 'Decke', 'Kuscheldecke in Größe 150-200', 'LEGO 75313', 'ISBN 978-3-16-148410-0', '1234-5678-9012', 'Tel. 0171-1234-5678', 'WH-1000XM5', 'AB12-CD34',
    'HAUS-BOOT-TOUR', 'KAFF-TEEE-MILCH', 'ABCD-EFGH-JKLM', 'A1B2-C3D4-E5F6', 'K7QM-2XTR-9HBW-4ZNP', 'XK7QM-2XTR-9HBW', 'K7QM-2XTR-9HBWX', 'k7qm-2xtr-9hbw', 'IBAN DE89 3704 0044 0532 0130 00',
    'Sony WH-1000XM5 2024-2025-2026', '2024-2025-2026', 'Gutschein 5000-2222-3333', 'x'.repeat(5000)]) no(text);
});
test('anything that is not text is none', () => {
  for (const value of [null, undefined, 12, {}, [], true]) no(value);
});
test('every possible code is recognised in a link, alone nearly every one', () => {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let seed = 11;
  let alone = 0;
  for (let i = 0; i < 4000; i += 1) {
    let code = '';
    for (let j = 0; j < 12; j += 1) {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      code += abc[Math.floor((seed / 2147483648) * 32)] + (j === 3 || j === 7 ? '-' : '');
    }
    yes(`${APP}#k=${code}`);
    yes(`Hallo! ${APP}#k=${code.replace(/-/g, '')} bis bald`);
    yes(code, { codes: [code] });
    if (isPersonal(`Code: ${code}`)) alone += 1;
  }
  assert.ok(alone > 3700, String(alone)); // only those without any digit are missed (about 3 in 100)
});
test('long texts are quick', () => {
  const t0 = Date.now();
  isPersonal('#k='.repeat(20000));
  isPersonal('K7QM-'.repeat(20000));
  isPersonal(`${APP}`.repeat(3000));
  isPersonal('%25'.repeat(20000));
  isPersonal('#&&&&'.repeat(8000));
  assert.ok(Date.now() - t0 < 1500, `${Date.now() - t0} ms`);
});
console.log(`own link: ${passed}/${passed} passed`);
