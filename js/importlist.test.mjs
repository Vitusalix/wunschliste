// Unit test for js/importlist.js. Run: node js/importlist.test.mjs
// Every list in here is invented.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readList, splitName, missingLines, LIMITS } from './importlist.js';

// preview.js cannot be loaded without a browser, its findUrl is taken from the file so that both stay the same.
const source = readFileSync(new URL('./preview.js', import.meta.url), 'utf8').match(/export (function findUrl[\s\S]*?\n})/)[1];
const findUrl = new Function(`${source}; return findUrl;`)();
const read = (text) => readList(text.split('\n'), findUrl);
const names = (text) => read(text).map((i) => i.title);
const ticked = (text) => read(text).filter((i) => i.checked).map((i) => i.title);

let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log(`ok  ${name}`); };

test('boxes of all kinds disappear from the name', () => {
  for (const box of ['- [ ] ', '[ ] ', '* [ ] ', '-[ ] ', '- [] ', '1. [ ] ', '+ [ ] ', '• ☐ ', '☐ ', '☐', '⬜ ', '□ ', '  - [ ] ', '- [ ] ', '- [ ]']) {
    assert.deepEqual(read(`${box}Decke`).map((i) => [i.title, i.checked]), [['Decke', true]], box);
  }
});
test('ticked boxes start unticked and say why', () => {
  for (const box of ['- [x] ', '[X] ', '☑ ', '☑️ ', '✅ ', '☒ ', '- [✓] ', '[ x ] ']) {
    assert.deepEqual(read(`${box}Decke`).map((i) => [i.title, i.checked, i.why]), [['Decke', false, 'schon abgehakt']], box);
  }
});
test('brackets that are no box stay', () => {
  assert.deepEqual(names('[Buch] Titel\n[xl] Pulli\nHemd [x] Größe'), ['[Buch] Titel', '[xl] Pulli', 'Hemd [x] Größe']);
});
test('empty lines, empty boxes and rulers are no wishes', () => {
  assert.deepEqual(names('- [ ]\n- [ ] \n[ ]\n☐\n\n---\n***\n- \n- [x]\nDecke'), ['Decke']);
});
test('a box with only a link has no name, the shop gives it', () => {
  assert.deepEqual(read('- [ ] https://shop.example.com/a').map((i) => [i.title, i.url, i.checked]), [['', 'https://shop.example.com/a', true]]);
});
test('with boxes: lines without box and link start unticked but stay', () => {
  const list = 'Kleinkram\n- [ ] Decke\nNur so ein Gedanke\nLampe https://licht.example.com/1\n- [ ] Tee';
  assert.deepEqual(names(list), ['Kleinkram', 'Decke', 'Nur so ein Gedanke', 'Lampe', 'Tee']);
  assert.deepEqual(ticked(list), ['Decke', 'Lampe', 'Tee']);
  assert.equal(read(list)[2].why, 'ohne Kästchen');
});
test('without boxes everything is as before', () => {
  assert.deepEqual(ticked('Kleinkram\nDecke\n- Tee\n* Buch'), ['Kleinkram', 'Decke', 'Tee', 'Buch']);
  assert.deepEqual(ticked('Meine Wunschliste 2026\nBücher:\nWeihnachten\nDecke'), ['Decke']);
});
test('a link line belongs to the line before it, also under a box', () => {
  assert.deepEqual(read('- [ ] Lampe\n  https://licht.example.com/1\n- [ ] Tee').map((i) => [i.title, i.url]), [['Lampe', 'https://licht.example.com/1'], ['Tee', null]]);
  assert.deepEqual(read('Kuscheldecke:\nhttps://a.example.com/1').map((i) => [i.title, i.url, i.checked]), [['Kuscheldecke', 'https://a.example.com/1', true]]);
  assert.equal(read('- [ ] Tee\nEine Idee\nhttps://a.example.com/1')[1].checked, true);
  assert.equal(read('- [x] Tee\nhttps://a.example.com/1')[0].checked, false);
});
test('a second link in the line goes into the note', () => {
  const [tea] = read('Zwei Tees https://tee.example.com/a https://tee.example.com/b www.tee.example.com/c');
  assert.equal(tea.url, 'https://tee.example.com/a');
  assert.equal(tea.note, 'Auch: https://tee.example.com/b\nAuch: https://www.tee.example.com/c');
  assert.equal(read('Tee\nhttps://a.example.com/1\nhttps://a.example.com/2').length, 2);
});
test('links in angle brackets, markdown links and links through Google', () => {
  assert.deepEqual(read('- [ ] [Lampe](https://licht.example.com/1)').map((i) => [i.title, i.url]), [['Lampe', 'https://licht.example.com/1']]);
  assert.deepEqual(read('Lampe <https://licht.example.com/1>').map((i) => [i.title, i.url]), [['Lampe', 'https://licht.example.com/1']]);
  assert.equal(read('Lampe https://www.google.com/url?q=https%3A%2F%2Flicht.example.com%2F1&sa=D')[0].url, 'https://licht.example.com/1');
});
test('a note line right below a wish belongs to it', () => {
  assert.deepEqual(read('- [ ] Schuhe\nNotiz: Größe 39\nNotiz: bitte fragen\n- [ ] Tee').map((i) => [i.title, i.note]), [['Schuhe', 'Größe 39\nbitte fragen'], ['Tee', '']]);
  assert.deepEqual(read('- Schuhe\n- Notiz: Größe 39').map((i) => [i.title, i.note]), [['Schuhe', 'Größe 39']]);
});
test('a note line without a wish above, with its own box or without text stays a line of its own', () => {
  assert.deepEqual(names('Notiz: erst lesen\nDecke'), ['Notiz: erst lesen', 'Decke']);
  assert.deepEqual(names('Bücher:\nNotiz: gern gebraucht'), ['Bücher', 'Notiz: gern gebraucht']);
  assert.deepEqual(names('- [ ] Decke\n- [ ] Notiz: Block A5'), ['Decke', 'Notiz: Block A5']);
  assert.deepEqual(names('- [ ] Decke\nNotizbuch'), ['Decke', 'Notizbuch']);
});
test('short names stay as they are', () => {
  for (const name of ['Schuhe (Größe 39)', 'Decke, grün', 'Tee - schwarz', 'x'.repeat(60)]) assert.deepEqual(splitName(name), { title: name, note: '' });
});
test('long names hand their extras to the note', () => {
  assert.deepEqual(splitName('Wanderschuhe in Größe 39 (wasserdicht, gern in Dunkelgrün, auch gebraucht)'),
    { title: 'Wanderschuhe in Größe 39', note: 'wasserdicht, gern in Dunkelgrün, auch gebraucht' });
  assert.deepEqual(splitName('Kuscheldecke in Dunkelgrün, mindestens 150 mal 200, am liebsten aus Baumwolle'),
    { title: 'Kuscheldecke in Dunkelgrün, mindestens 150 mal 200', note: 'am liebsten aus Baumwolle' });
  assert.deepEqual(splitName('Das große Buch der Sterne – bitte die neue Ausgabe mit den Karten hinten drin'),
    { title: 'Das große Buch der Sterne', note: 'bitte die neue Ausgabe mit den Karten hinten drin' });
});
test('a comma inside brackets does not split, brackets in the middle stay', () => {
  const name = 'Spiel (Version 2, deutsch) für vier Leute, das man draußen und drinnen spielen kann';
  assert.deepEqual(splitName(name), { title: 'Spiel (Version 2, deutsch) für vier Leute', note: 'das man draußen und drinnen spielen kann' });
});
test('names without a place to split: up to 120 as they are, beyond that shortened with everything in the note', () => {
  const ok = 'Wort '.repeat(20).trim();
  assert.deepEqual(splitName(ok), { title: ok, note: '' });
  const long = 'Wort '.repeat(40).trim();
  const { title, note } = splitName(long);
  assert.ok(title.length <= LIMITS.title && title.endsWith('…'));
  assert.equal(note, long);
  const solid = 'x'.repeat(300);
  assert.ok(splitName(solid).title.length <= LIMITS.title);
  assert.equal(splitName(solid).note, solid);
});
test('what does not fit anywhere is reported and starts unticked, nothing is cut', () => {
  const huge = `Decke, ${'sehr '.repeat(250)}weich`;
  const [item] = read(huge);
  assert.equal(item.checked, false);
  assert.match(item.problem, /Zeichen zu lang für die Notiz/);
  assert.ok(item.note.length > LIMITS.note);
  assert.match(read(`Decke https://a.example.com/${'x'.repeat(2100)}`)[0].problem, /Link ist zu lang/);
  assert.equal(read('Decke')[0].problem, null);
});
test('numbers at the start: only a counted list loses them', () => {
  assert.deepEqual(names('1. Decke\n2. Tee'), ['Decke', 'Tee']);
  assert.deepEqual(names('3. Band der Reihe\nDecke'), ['3. Band der Reihe', 'Decke']);
  assert.deepEqual(names('a) Decke\nb) Tee'), ['Decke', 'Tee']);
  assert.deepEqual(names('z. B. Socken\nz. B. Tee'), ['z. B. Socken', 'z. B. Tee']);
});
test('markdown headings start unticked', () => {
  assert.deepEqual(read('# Kleinkram\n## Draußen\nDecke').map((i) => [i.title, i.checked]), [['Kleinkram', false], ['Draußen', false], ['Decke', true]]);
});
test('prices still work, also behind a box', () => {
  assert.deepEqual(read('- [ ] Roman ca. 12 €\n- [ ] Spiel ab 20 €').map((i) => [i.title, i.price]), [['Roman', '12 €'], ['Spiel', 'ab 20 €']]);
  assert.deepEqual(names('20 €'), ['20 €']);
});
test('invisible signs of some note apps disappear', () => {
  assert.deepEqual(names('﻿- [ ] Decke​\n⁠'), ['Decke']);
});

// Nothing may get lost: many made-up lists, every word and every link has to be found again somewhere.
const words = (text) => text.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || [];
test('3000 random lists: no word, no link gets lost', () => {
  let seed = 7;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  const pick = (list) => list[rnd(list.length)];
  const word = () => pick(['Decke', 'Tee', 'Lampe', 'Größe', 'grün', 'XL', '39', 'Zelt', 'für', 'draußen', 'Buch', 'A5', 'B12', 'Öl']);
  const text = (n) => Array.from({ length: n }, () => word() + pick(['', '', '', ',', ' -', ';', ' –', ')', ' (', ':'])).join(' ');
  const link = () => `https://${pick(['a', 'b', 'c'])}${rnd(50)}.example.com/${rnd(9999)}`;
  for (let i = 0; i < 3000; i += 1) {
    const list = Array.from({ length: 1 + rnd(8) }, () => pick(['- [ ] ', '[ ] ', '- [x] ', '☐ ', '- ', '', '', 'Notiz: ', '1. ', '2. ', '# ', '☑ ', '-[ ]'])
      + pick([() => text(1 + rnd(4)), () => text(8 + rnd(30)), () => link(), () => `${text(2)} ${link()} ${link()}`, () => `${text(1)} ${5 + rnd(90)} €`, () => ''])());
    const items = readList(list, findUrl);
    const all = items.map((x) => [x.title, x.url, x.price, x.note].filter(Boolean).join('\n')).join('\n');
    const have = new Set(words(all));
    for (const line of list) {
      for (const url of line.match(/https?:\/\/\S+/g) || []) assert.ok(all.includes(url.replace(/[),.;!?]+$/, '')), `${JSON.stringify(list)} lost ${url}`);
      const body = line.replace(/https?:\/\/\S+/g, ' ').replace(/^\s*(?:[-*]|\d\.)?\s*(?:\[.?\]|[☐☑])?\s*(?:Notiz:|#)?\s*/, '');
      for (const w of words(body)) assert.ok(have.has(w), `${JSON.stringify(list)} lost ${w}`);
    }
    for (const x of items) {
      assert.ok(x.title.length <= LIMITS.title, x.title);
      assert.ok(x.title || x.url, JSON.stringify(list));
      assert.ok(!/^\[.?\]|^[☐☑]/.test(x.title), x.title);
      assert.ok(x.problem || x.note.length <= LIMITS.note);
      assert.ok(!(x.problem && x.checked));
    }
  }
});
test('words that rich text hides are found', () => {
  assert.deepEqual(missingLines('Decke\nTee\nLampe grün', ['Decke', 'Lampe']), ['Tee', 'Lampe grün']);
  assert.deepEqual(missingLines('Decke\r\nTee', ['Tee', 'decke']), []);
});
console.log(`import list: ${passed}/${passed} passed`);
