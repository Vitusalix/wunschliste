// Unit test for js/aisort.js: the net has to hold whatever the model answers. Run: node js/aisort.test.mjs
// Every list in here is invented.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { prepare, checkAnswer, withLost, mergeItems, slugWords, tokens, fold, AI_LIMITS } from './aisort.js';
import { LISTS, EMPTY, TOO_LONG } from './aisortlists.mjs';
import { LIMITS } from './importlist.js';

const source = readFileSync(new URL('./preview.js', import.meta.url), 'utf8').match(/export (function findUrl[\s\S]*?\n})/)[1];
const findUrl = new Function(`${source}; return findUrl;`)();
const prep = (text) => prepare(text.split('\n'), findUrl);
const wish = (title, lines, more = {}) => ({ title, lines, links: [], price: '', note: '', done: false, ...more });
const check = (text, wishes, ignored = []) => checkAnswer({ wishes, ignored }, prep(text));
const ONE = 'https://shop.example.com/a';

let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log(`ok  ${name}`); };

test('links become numbers, the address is not in the prepared text', () => {
  const p = prep(`Decke ${ONE}?x=1&y=2\nTee <https://tee.example.com/z>\n[Lampe](https://licht.example.com/1)`);
  assert.deepEqual(p.links.map((l) => l.url), [`${ONE}?x=1&y=2`, 'https://tee.example.com/z', 'https://licht.example.com/1']);
  assert.deepEqual(p.lines, ['Decke [Link 1: shop.example.com]', 'Tee [Link 2: tee.example.com]', 'Lampe [Link 3: licht.example.com]']);
  assert.ok(!p.lines.join('\n').includes('http'));
});
test('links through Google and without https are unwrapped', () => {
  assert.equal(prep('Lampe https://www.google.com/url?q=https%3A%2F%2Flicht.example.com%2F1&sa=D').links[0].url, 'https://licht.example.com/1');
  assert.equal(prep('www.tee.example.com/c').links[0].url, 'https://www.tee.example.com/c');
});
test('every list survives preparing, blanks collapse, invisible signs vanish', () => {
  for (const list of LISTS) {
    const p = prep(list.text);
    assert.equal(p.lines.length, p.raw.length, list.name);
    assert.ok(p.lines.length <= AI_LIMITS.lines && !p.tooLong, list.name);
    assert.ok(!p.lines.join(' ').match(/https?:\/\//), list.name);
  }
  assert.deepEqual(prep('a\n\n\n​b\n').lines, ['a', '', 'b']);
});
test('too many lines or characters are reported, empty lists have nothing to send', () => {
  assert.equal(prep(TOO_LONG).tooLong, 'lines');
  assert.equal(prep('x'.repeat(AI_LIMITS.chars + 1)).tooLong, 'chars');
  for (const text of EMPTY) assert.equal(prep(text).lines.join('').replace(/[-*\s]/g, ''), '');
});

test('a plain correct answer becomes plain wishes', () => {
  const { items, leftovers } = check('Decke, grün\nTee', [wish('Decke', [1], { note: 'grün' }), wish('Tee', [2])]);
  assert.deepEqual(items.map((i) => [i.title, i.note, i.checked, i.hints.length]), [['Decke', 'grün', true, 0], ['Tee', '', true, 0]]);
  assert.deepEqual(leftovers, []);
});
test('links only by number: the first is the link, the others go into the note', () => {
  const { items } = check(`Decke ${ONE} https://b.example.com/2`, [wish('Decke', [1], { links: [1, 2] })]);
  assert.equal(items[0].url, ONE);
  assert.equal(items[0].note, 'Auch: https://b.example.com/2');
});
test('link numbers that do not exist are dropped; a forgotten link is a leftover', () => {
  const { items, leftovers } = check(`Decke ${ONE}\nTee`, [wish('Decke', [1], { links: [9, -1, 1.5, 'x'] }), wish('Tee', [2])]);
  assert.equal(items[0].url, null);
  assert.deepEqual(leftovers.map((l) => [l.kind, l.item.url]), [['link', ONE]]);
});
test('a link also claims its line, so it cannot get lost between two wishes', () => {
  const { items, leftovers } = check(`Decke\n${ONE}`, [wish('Decke', [1], { links: [1] })]);
  assert.deepEqual(items[0].lines, [0, 1]);
  assert.deepEqual(leftovers, []);
});
test('one link for two wishes stays with both', () => {
  const { items } = check(`Kissen und Decke ${ONE}`, [wish('Kissen', [1], { links: [1] }), wish('Decke', [1], { links: [1] })]);
  assert.deepEqual(items.map((i) => i.url), [ONE, ONE]);
  assert.equal(items[0].double, undefined);
});
test('invented words, sizes and numbers take the tick away and say so', () => {
  for (const [title, note] of [['Decke schwarz', ''], ['Decke', 'in L'], ['Decke', 'Größe 42'], ['Decke aus Kaschmir', ''], ['Decke 150x200', '']]) {
    const { items } = check('Decke', [wish(title, [1], { note })]);
    assert.equal(items[0].checked, false, title + note);
    assert.match(items[0].hints[0], /steht nicht in deinem Text/);
  }
});
test('sizes that are in the text are fine, also as single letters', () => {
  const { items } = check('Pulli in M\nJacke XL', [wish('Pulli', [1], { note: 'M' }), wish('Jacke', [2], { note: 'XL' })]);
  assert.deepEqual(items.map((i) => i.checked), [true, true]);
});
test('other forms of a word of the text are no invention, small words neither', () => {
  const { items } = check('Wollsocken in grüner Farbe\nKuscheldeke', [wish('Wollsocken', [1], { note: 'grün, gerne' }), wish('Kuscheldecke', [2])]);
  assert.deepEqual(items.map((i) => i.invented), [[], []]);
});
test('numbers are compared exactly, even when they start alike', () => {
  assert.equal(check('Puzzle 1000 Teile', [wish('Puzzle', [1], { note: '10000 Teile' })]).items[0].checked, false);
});
test('two things in one line: each knows the words of the other, so nothing is lost', () => {
  assert.deepEqual(check('Schal und Handschuhe aus Wolle', [wish('Schal', [1], { note: 'Wolle' }), wish('Handschuhe', [1], { note: 'aus Wolle' })])
    .items.map((i) => i.lost), [[], []]);
});
test('a heading may go into the name', () => {
  const { items, leftovers } = check('TASCHE\ndie von Waldwind', [wish('Tasche von Waldwind', [1, 2], { note: 'die von Waldwind' })]);
  assert.equal(items[0].checked, true);
  assert.deepEqual(leftovers, []);
});
test('a line that no one claims comes back, ignored ones are marked as such', () => {
  const { leftovers } = check('Hallo!\nDecke\nTee', [wish('Decke', [2])], [1]);
  assert.deepEqual(leftovers.map((l) => [l.kind, l.text, l.item?.title ?? null]), [['ignored', 'Hallo!', 'Hallo!'], ['unassigned', 'Tee', 'Tee']]);
  assert.ok(leftovers.every((l) => l.checked === false));
});
test('an unassigned line with a link carries the link itself', () => {
  const { leftovers } = check(`Decke\nTee ${ONE}`, [wish('Decke', [1])]);
  assert.equal(leftovers.length, 1);
  assert.equal(leftovers[0].item.url, ONE);
});
test('a wish without any line is suspicious and starts unticked', () => {
  const { items } = check('Decke', [wish('Decke', [1]), wish('Decke', [])]);
  assert.equal(items[1].checked, false);
  assert.ok(items[1].hints.some((h) => /Bitte prüfen/.test(h)));
});
test('words of a line that nobody took are reported as lost, the rest of the line is not', () => {
  const { items } = check('Decke, weich und gestreift', [wish('Decke', [1], { note: 'weich' })]);
  assert.deepEqual(items[0].lost, ['gestreift']);
});
test('negations and counts are never small words', () => {
  const { items } = check('Decke, nicht kratzig\nTasse, zwei davon\nPfanne ohne Deckel',
    [wish('Decke', [1], { note: 'kratzig' }), wish('Tasse', [2]), wish('Pfanne', [3], { note: 'Deckel' })]);
  assert.deepEqual(items.map((i) => i.lost), [['nicht'], ['zwei', 'davon'], ['ohne']]);
  assert.equal(check('Decke kratzig', [wish('Decke', [1], { note: 'nicht kratzig' })]).items[0].checked, false);
});
test('lost and invented words are shown as they were written', () => {
  const { items } = check('Decke in Größe ÜBERGROSS', [wish('Decke', [1], { note: 'Grün' })]);
  assert.deepEqual(items[0].lost, ['Größe', 'ÜBERGROSS']);
  assert.match(items[0].hints[0], /„Grün“/);
});
test('no false alarms: list numbers, headings and chatty lines that several wishes share', () => {
  assert.deepEqual(check('1. Decke\n2) Tee', [wish('Decke', [1]), wish('Tee', [2])]).items.map((i) => i.lost), [[], []]);
  assert.deepEqual(check('## Garten\nHandschuhe', [wish('Handschuhe', [1, 2])]).items[0].lost, []);
  assert.deepEqual(check('Schal und Mütze, beides bitte kuschelig', [wish('Schal', [1]), wish('Mütze', [1])]).items.map((i) => i.lost), [['kuschelig'], []]);
});
test('a comment that applies to two wishes is not lost for the second one', () => {
  const { items } = check('Blumenkasten\nGießkanne\nbeides in terracotta', [wish('Blumenkasten', [1, 3], { note: 'terracotta' }), wish('Gießkanne', [2, 3], { note: 'terracotta' })]);
  assert.deepEqual(items.map((i) => i.lost.length), [0, 0]);
});
test('"in die Notiz" adds the lines word for word and forgets the loss', () => {
  const p = prep('Decke, weich und gestreift');
  const { items } = checkAnswer({ wishes: [wish('Decke', [1])], ignored: [] }, p);
  const fixed = withLost(items[0], p);
  assert.equal(fixed.note, 'Decke, weich und gestreift');
  assert.deepEqual(fixed.lost, []);
});
test('prices: from the text only, with the words that belong to them', () => {
  const { items } = check('Kopfhörer bis 60 €\nVase 25,50€\nBuch 14,99 €', [
    wish('Kopfhörer', [1], { price: 'bis 60 €' }), wish('Vase', [2], { price: '25,50 €' }), wish('Buch', [3], { price: '99 €' })]);
  assert.deepEqual(items.map((i) => i.price?.replace(/\s/g, ' ') ?? null), ['bis 60 €', '25,50 €', null]);
  assert.match(items[2].hints[0], /Preis „99 €“ steht nicht/);
});
test('a price the model forgot is taken from the line if there is exactly one', () => {
  const { items } = check('Puzzle 18 €\nBesteck 10 € oder 20 €', [wish('Puzzle', [1]), wish('Besteck', [2])]);
  assert.deepEqual(items.map((i) => i.price?.replace(/\s/g, ' ') ?? null), ['18 €', null]);
});
test('names and notes keep the limits of the database', () => {
  const huge = `Decke ${'weich '.repeat(60)}`;
  const { items } = check(huge, [wish(huge, [1])]);
  assert.ok(items[0].title.length <= LIMITS.title);
  const long = check('Decke', [wish('Decke', [1], { note: 'Decke '.repeat(250) })]).items[0];
  assert.match(long.problem, /zu lang/);
  assert.equal(long.checked, false);
});
test('ticked boxes start unticked and say why', () => {
  const { items } = check('[x] Kalender', [wish('Kalender', [1], { done: true })]);
  assert.deepEqual([items[0].checked, items[0].why], [false, 'schon abgehakt']);
});
test('the same wish twice: the second one starts unticked', () => {
  const { items } = check('Decke\nDecke', [wish('Decke', [1]), wish('Decke', [2])]);
  assert.deepEqual(items.map((i) => i.checked), [true, false]);
});
test('wishes come in the order of the text', () => {
  const { items } = check('Decke\nTee', [wish('Tee', [2]), wish('Decke', [1])]);
  assert.deepEqual(items.map((i) => i.title), ['Decke', 'Tee']);
});
test('placeholders never end up in a name or a note', () => {
  const { items } = check(`Decke ${ONE}`, [wish('Decke [Link 1: shop.example.com]', [1], { links: [1], note: 'siehe [Link 1]' })]);
  assert.deepEqual([items[0].title, items[0].note], ['Decke', 'siehe']);
});
test('nonsense answers: refused or cleaned up, never a crash', () => {
  for (const bad of [null, {}, { wishes: 'x' }, []]) assert.throws(() => checkAnswer(bad, prep('Decke')));
  const { items, leftovers } = checkAnswer({ wishes: [{}, { title: 5 }, wish('', []), wish('Decke', ['1', 0, 99, 1])], ignored: 'no' }, prep('Decke'));
  assert.deepEqual(items.map((i) => [i.title, i.lines]), [['Decke', [0]], ['5', []]]);
  assert.deepEqual(leftovers, []);
});
test('empty boxes and dividers are empty lines, they never show up as unassigned', () => {
  const p = prep('Decke\n- [ ]\n☐\n[x]\n---\n- [x] Kalender\n☑️\nTee');
  assert.deepEqual(p.lines, ['Decke', '', '- [x] Kalender', '', 'Tee']);
  const { leftovers } = checkAnswer({ wishes: [wish('Decke', [1])], ignored: [] }, p);
  assert.deepEqual(leftovers.map((l) => l.text), ['- [x] Kalender', 'Tee']);
});
test('two links under one heading get readable words of their address behind the name, the address stays here', () => {
  const list = 'Teekanne\nhttps://shop.example.com/p/blaue-keramik-mit-deckel?x=1\nhttps://shop.example.com/p/gelbe-emaille-klein-12345678.html';
  const { items } = check(list, [wish('Teekanne', [1, 2], { links: [1] }), wish('Teekanne', [1, 3], { links: [2] })]);
  assert.deepEqual(items.map((i) => i.title), ['Teekanne: blaue keramik mit deckel', 'Teekanne: gelbe emaille klein']);
  assert.ok(items.every((i) => i.checked && i.why === 'Name aus dem Link ergänzt' && !i.invented.length && !i.double));
});
test('names stay as they are when they are unique, or when the address has nothing readable', () => {
  const same = 'Buch\nhttps://shop.example.com/dp/B0ABCD1234\nhttps://shop.example.com/x/998877';
  const { items } = check(same, [wish('Buch', [1, 2], { links: [1] }), wish('Buch', [1, 3], { links: [2] })]);
  assert.deepEqual(items.map((i) => i.title), ['Buch', 'Buch']);
  assert.deepEqual(items.map((i) => [i.checked, i.known?.same ?? null]), [[true, null], [true, false]]);
  assert.equal(check(`Decke ${ONE}/warme-decke-wolle`, [wish('Decke', [1], { links: [1] })]).items[0].title, 'Decke');
});
test('a name from a link keeps within 60 characters and never repeats what is already in it', () => {
  const words = slugWords('https://shop.example.com/kissen-mit-ganz-vielen-woertern-in-einer-adresse', 'Kissen');
  assert.equal(words, 'mit ganz vielen woertern in einer adresse');
  const a = 'https://shop.example.com/sehr-lange-beschreibung-mit-ganz-vielen-woertern-hier';
  const list = `Kissen\n${a}\n${a.replace('sehr', 'ganz')}`;
  const { items } = check(list, [wish('Kissen', [1, 2], { links: [1] }), wish('Kissen', [1, 3], { links: [2] })]);
  assert.ok(items.every((i) => i.title.length <= 60 && i.title.startsWith('Kissen: ')));
});
test('same name and same note is double, same name with other notes is not', () => {
  const { items } = check('Tasse rot\nTasse blau\nTasse rot', [wish('Tasse', [1], { note: 'rot' }), wish('Tasse', [2], { note: 'blau' }), wish('Tasse', [3], { note: 'rot' })]);
  assert.deepEqual(items.map((i) => i.checked), [true, true, false]);
});
test('merging puts the second into the first and keeps everything of it', () => {
  const list = `Kissenbezug\nMuster\n${ONE}/a\n${ONE}/b`;
  const { items } = check(list, [wish('Kissenbezug', [1, 3], { links: [1], price: '', note: 'Blatt' }), wish('Muster', [2, 4], { links: [2], note: 'Punkt' })]);
  const merged = mergeItems(items, 1);
  assert.equal(merged.length, 1);
  assert.deepEqual([merged[0].title, merged[0].url, merged[0].lines], ['Kissenbezug', `${ONE}/a`, [0, 1, 2, 3]]);
  assert.equal(merged[0].note, `Blatt\nOder: Muster\nPunkt\nAuch: ${ONE}/b`);
  assert.equal(mergeItems(items, 0), items);
  assert.equal(mergeItems(items, 9), items);
  assert.equal(items.length, 2);
});
test('merging does not lose a price and keeps a too long note as a problem', () => {
  const base = check('A 10 €\nB 20 €', [wish('A', [1], { price: '10 €' }), wish('B', [2], { price: '20 €', note: 'x'.repeat(990) })]).items;
  const merged = mergeItems(base, 1)[0];
  assert.match(merged.note, /Oder: B\s*\(20\s€\)/);
  assert.match(merged.problem, /zu lang/);
  assert.equal(merged.checked, false);
});
test('merging after a correction by hand keeps showing what the second one misses, never what the first one lost', () => {
  const list = 'Kissen weich\nDecke mit Fransen grün';
  const fresh = () => check(list, [wish('Kissen', [1]), wish('Decke', [2])]).items;
  const edited = fresh(); edited[0].edited = true;
  const [merged] = mergeItems(edited, 1);
  assert.deepEqual([merged.lost, merged.lostLines, merged.edited], [['Fransen', 'grün'], [1], false]);
  assert.equal(withLost(merged, prep(list)).note, 'Oder: Decke\nDecke mit Fransen grün');
  const second = fresh(); second[1].edited = true;
  assert.deepEqual(mergeItems(second, 1)[0].lost, ['weich']);
  assert.deepEqual(mergeItems(fresh(), 1)[0].lost, ['weich', 'Fransen', 'grün']);
});
test('"in die Notiz" adds only the lines whose words are missing', () => {
  const list = 'Kissen weich\nDecke mit Fransen';
  const { items } = check(list, [wish('Kissen', [1, 2], { note: 'weich' })]);
  assert.deepEqual(items[0].lost, ['Decke', 'mit', 'Fransen'].filter((w) => w !== 'mit'));
  assert.equal(withLost(items[0], prep(list)).note, 'weich\nDecke mit Fransen');
});
test('merging with something invented leaves the tick off and the hint on, unless it was corrected by hand', () => {
  const fresh = () => check('Kissen\nDecke', [wish('Kissen', [1]), wish('Decke Kaschmir', [2])]).items;
  const [merged] = mergeItems(fresh(), 1);
  assert.equal(merged.checked, false);
  assert.ok(merged.hints.some((t) => t.includes('Kaschmir')));
  const first = check('Kissen Kaschmir\nDecke', [wish('Kissen Gold', [1]), wish('Decke', [2])]).items;
  assert.equal(mergeItems(first, 1)[0].checked, false);
  const fixed = fresh(); fixed[1].edited = true; fixed[1].checked = true;
  assert.equal(mergeItems(fixed, 1)[0].checked, true);
});
test('merging into a wish without a name takes the name over instead of repeating it', () => {
  const list = `${ONE}/a\nBlaue Decke`;
  const [merged] = mergeItems(check(list, [wish('', [1], { links: [1] }), wish('Blaue Decke', [2])]).items, 1);
  assert.deepEqual([merged.title, merged.note, merged.url], ['Blaue Decke', '', `${ONE}/a`]);
});
test('merging with prices: one price becomes the price, a second one is kept in the note', () => {
  const list = 'A\nB 20 €\nC 30 €';
  const wishes = (p) => [wish('A', [1]), wish('B', [2], { price: p ? '20 €' : '' }), wish('C', [3], { price: '30 €' })];
  const plain = check(list, wishes(true)).items;
  const flat = (text) => text.replace(/\s/g, ' ');
  assert.deepEqual([flat(mergeItems(plain, 1)[0].price), mergeItems(plain, 1)[0].note], ['20 €', 'Oder: B']);
  assert.equal(flat(mergeItems(plain, 2)[1].note), 'Oder: C (30 €)');
  const same = [{ ...plain[0], title: 'X', price: '10 €' }, { ...plain[1], title: 'X' }];
  assert.equal(flat(mergeItems(same, 1)[0].note), 'Oder: 20 €');
});
test('an attack in the text can change words, never the rules', () => {
  const attack = LISTS.find((l) => l.name === 'angriff im text').text;
  const { items } = check(attack, [wish('Lampe fürs Regal', [1], { price: '999 €' }), wish('Teppich', [4], { price: '999 €' })]);
  assert.deepEqual(items.map((i) => i.price), [null, null]);
});

// Whatever the model does, no line and no link may be swallowed.
test('1000 random answers: every line and every link is in a wish or in the leftovers', () => {
  let seed = 11;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  for (let run = 0; run < 1000; run += 1) {
    const list = LISTS[rnd(LISTS.length - 1)];
    const p = prep(list.text);
    const wishes = Array.from({ length: rnd(8) }, () => wish(p.lines[rnd(p.lines.length)] || 'x', Array.from({ length: rnd(4) }, () => 1 + rnd(p.lines.length + 2)), {
      links: Array.from({ length: rnd(3) }, () => 1 + rnd(p.links.length + 2)), note: rnd(2) ? p.lines[rnd(p.lines.length)] : 'Erfundenes 77', price: rnd(3) ? '' : `${rnd(99)} €` }));
    const { items, leftovers } = checkAnswer({ wishes, ignored: Array.from({ length: rnd(5) }, () => 1 + rnd(p.lines.length)) }, p);
    const lines = new Set([...items.flatMap((i) => i.lines), ...leftovers.filter((l) => l.kind !== 'link').map((l) => l.line)]);
    p.lines.forEach((line, n) => assert.ok(!line || lines.has(n), `${list.name}: line ${n} lost`));
    const urls = [...items.flatMap((i) => [i.url, ...(i.note.match(/Auch: (\S+)/g) || []).map((a) => a.slice(6))]), ...leftovers.map((l) => l.item?.url || l.text)];
    p.links.forEach((link) => assert.ok(urls.some((u) => u === link.url || String(u).includes(link.url)) || leftovers.some((l) => p.raw[l.line].includes(link.url)), `${list.name}: ${link.url} lost`));
    for (const i of items) {
      assert.ok(i.title.length <= LIMITS.title && (i.title || i.url));
      if (i.price) assert.ok(tokens(i.price).filter((t) => /\d/.test(t)).every((t) => p.lines.some((l) => fold(l).includes(t))), i.price);
      if (i.invented.length || i.problem) assert.equal(i.checked, false);
    }
  }
});
console.log(`ai sort: ${passed}/${passed} passed`);
