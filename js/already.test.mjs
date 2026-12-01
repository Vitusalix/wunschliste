// Unit test for js/already.js: what stands on the own list already. Run: node js/already.test.mjs
// Every wish, text and link in here is invented.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { linkKey, nameKey, markKnown, knownSummary, ownWishes } from './already.js';
import { prepare, checkAnswer, mergeItems } from './aisort.js';
import { arrivedWishes, knownIds } from './once.js';
import { readList } from './importlist.js';

const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
const findUrl = new Function(`${read('./preview.js').match(/export (function findUrl[\s\S]*?\n})/)[1]}; return findUrl;`)();
const SHOP = 'https://shop.example.com';
const item = (title, more = {}) => ({ title, url: null, price: null, note: '', checked: true, problem: null, ...more });
const mark = (items, mine = [], more = {}) => markKnown(items, mine, { first: true, ...more });
const ticks = (items) => items.map((i) => i.checked);
const texts = (items) => items.map((i) => i.known?.text ?? null);
const lines = (text, mine = []) => mark(readList(text.split('\n'), findUrl), mine);
const wish = (title, at, more = {}) => ({ title, lines: at, links: [], price: '', note: '', done: false, ...more });
const ai = (text, wishes, mine = []) => checkAnswer({ wishes, ignored: [] }, prepare(text.split('\n'), findUrl), mine);

let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log(`ok  ${name}`); };

test('links: what ads hang on, www, https, the slash at the end and the part behind # do not count', () => {
  const key = linkKey(`${SHOP}/decke?farbe=blau`);
  for (const same of ['http://shop.example.com/decke?farbe=blau', 'https://www.shop.example.com/decke/?farbe=blau', 'shop.example.com/decke?farbe=blau',
    `${SHOP}/decke?utm_source=x&farbe=blau&utm_campaign=y`, `${SHOP}/decke?farbe=blau&gclid=1`, `${SHOP}/decke?fbclid=1&farbe=blau#bewertungen`,
    `${SHOP}/decke?srsltid=Abc&farbe=blau`, 'https://SHOP.example.com/decke?farbe=blau', `${SHOP}/decke?farbe=blau#`]) assert.equal(linkKey(same), key, same);
});
test('links: every other parameter, path, shop, port and the size of letters in the path stay', () => {
  const all = [`${SHOP}/decke`, `${SHOP}/decke?farbe=blau`, `${SHOP}/decke?farbe=rot`, `${SHOP}/decke?id=1`, `${SHOP}/decke?id=2`, `${SHOP}/Decke`,
    `${SHOP}/decke/2`, 'https://andere.example.com/decke', `${SHOP}:8443/decke`, `${SHOP}/?p=1`, `${SHOP}/?p=2`, `${SHOP}/#/p/1`, `${SHOP}/#/p/2`,
    `${SHOP}/decke?utm=1`, `${SHOP}/decke?tag=2`, `${SHOP}/decke?ref=3`, 'https://de.shop.example.com/decke', `${SHOP}/a%2Fb`, `${SHOP}/a/b`];
  assert.equal(new Set(all.map(linkKey)).size, all.length);
});
test('links: the order of the parameters does not matter', () => {
  assert.equal(linkKey(`${SHOP}/d?a=1&b=2`), linkKey(`${SHOP}/d?b=2&a=1`));
  assert.notEqual(linkKey(`${SHOP}/d?a=1&b=2`), linkKey(`${SHOP}/d?a=1%26b%3D2`));
});
test('links: Amazon by the number of the product, per country', () => {
  const key = linkKey('https://www.amazon.de/dp/B0ABCD1234');
  for (const same of ['https://amazon.de/Blaue-Decke/dp/B0ABCD1234/ref=sr_1_1?keywords=x&tag=y-21', 'https://www.amazon.de/gp/product/B0ABCD1234?th=1&psc=1',
    'https://m.amazon.de/gp/aw/d/B0ABCD1234/', 'http://www.amazon.de/dp/b0abcd1234#x']) assert.equal(linkKey(same), key, same);
  for (const other of ['https://www.amazon.de/dp/B0ABCD1235', 'https://www.amazon.com/dp/B0ABCD1234', 'https://amazon.de.example.com/dp/B0ABCD1234',
    'https://notamazon.de/dp/B0ABCD1234', 'https://www.amazon.de/dp/B0ABCD12345']) assert.notEqual(linkKey(other), key, other);
  assert.equal(linkKey('https://www.amazon.de/hz/wishlist/ls/AB/ref=abc?ref_=x&tag=y'), linkKey('https://www.amazon.de/hz/wishlist/ls/AB'));
});
test('links: the front page of a shop says nothing about the product', () => {
  for (const none of [SHOP, `${SHOP}/`, `${SHOP}/?utm_source=x`, `${SHOP}/#top`, 'https://www.amazon.de/', '', null, undefined, 'kein Link', 'decke', 'localhost', 'http://localhost/x', 'http://', 'https://']) assert.equal(linkKey(none), null, String(none));
});
test('names: capitals, spaces and signs do not count, everything else does', () => {
  for (const same of ['Blaue Decke', ' blaue  decke ', 'Blaue Decke!', 'BLAUE-DECKE', '„Blaue Decke“', 'Blaue Decke 🎁', `Blaue${String.fromCharCode(160)}Decke`]) assert.equal(nameKey(same), 'blaue decke', same);
  const all = ['Decke', 'Decke 2', 'Decken', 'Decke M', 'Decke L', 'Bar', 'Bär', 'C', 'C++', '🎁', '🎄', 'Maße', 'Masse'];
  assert.equal(new Set(all.map(nameKey)).size, all.length);
  assert.equal(nameKey('Bär'.normalize('NFD')), nameKey('Bär'));
  for (const none of ['', '  ', null, undefined]) assert.equal(nameKey(none), '');
});

const OLD = [item('Teekanne aus Glas', { url: `${SHOP}/kanne` }), item('Kuschelsocken'), item('Handyhülle', { url: `${SHOP}/huelle-blau` })];
test('the same link: no tick, with the name of the wish on the list, whatever the entry is called', () => {
  const items = mark([item('Kanne', { url: 'https://www.shop.example.com/kanne/?utm_source=chat', note: 'bitte groß' })], OLD);
  assert.deepEqual(ticks(items), [false]);
  assert.equal(items[0].known.text, 'Steht schon auf deiner Liste: „Teekanne aus Glas“');
});
test('the same name: no tick, unless both have a link of their own', () => {
  const items = mark([item('kuschelsocken'), item('Kuschelsocken!', { url: `${SHOP}/socken` }), item('Handyhülle'), item('Handyhülle', { url: `${SHOP}/huelle-rot` })], OLD);
  assert.deepEqual(ticks(items), [false, false, false, true]);
  assert.equal(items[3].known.text, 'Auf deiner Liste steht „Handyhülle“ mit einem anderen Link.');
  assert.equal(items[3].off, undefined);
});
test('a chain never takes the tick off all of them: what has none itself is no reason for another one', () => {
  const items = mark([item('Handyhülle'), item('Handyhülle', { url: `${SHOP}/huelle-rot` })], OLD);
  assert.deepEqual(ticks(items), [false, true]);
  assert.deepEqual(ticks(mark([item('A', { url: `${SHOP}/1` }), item('B', { url: `${SHOP}/1` }), item('B')])), [true, false, true]);
});
test('the same words, once as a name and once as name and note, are the same wish', () => {
  const mine = [item('Kanne', { note: '0,75 l, blau' }), item('Schirm, klein genug für die Tasche'), item('Hülle', { note: 'rot', url: `${SHOP}/1` })];
  const items = mark([item('Kanne 0,75 l (blau)'), item('Schirm', { note: `klein genug für die Tasche\nAuch: ${SHOP}/x` }), item('Hülle rot'),
    item('Hülle rot', { url: `${SHOP}/2` }), item('Kanne 1 l, blau'), item('Schirm', { note: 'klein' })], mine);
  assert.deepEqual(ticks(items), [false, false, false, true, true, true]);
  assert.equal(items[3].known.same, false);
  assert.deepEqual(ticks(mark([item('Tasse', { note: 'rot' }), item('Tasse rot'), item('Tasse blau')])), [true, false, true]);
});
test('the number of a list in front of the name does not count, but two numbers make two wishes', () => {
  const mine = [item('1. Buch über Pilze'), item('Schal'), item('1. Staffel')];
  const items = mark([item('Buch über Pilze'), item('12) Schal'), item('2. Staffel'), item('4.Schal'), item('1. Staffel'), item('2 Buch über Pilze')], mine);
  assert.deepEqual(ticks(items), [false, false, true, false, false, true]);
  assert.deepEqual(ticks(mark([item('1. Staffel'), item('2. Staffel'), item('3.'), item('4.')])), [true, true, true, true]);
});
test('the front page of a shop: same name and same shop is the same, another shop is another wish, the shop alone says nothing', () => {
  const items = mark([item('Gutschein', { url: 'https://buch.example.com' }), item('Gutschein', { url: 'https://www.buch.example.com/' }),
    item('Gutschein', { url: 'https://tee.example.com/' }), item('Überraschung', { url: 'https://buch.example.com/' })]);
  assert.deepEqual(ticks(items), [true, false, true, true]);
  assert.equal(items[3].known, null);
});
test('an entry without a note and one with a note and the same name: the second one has no tick', () => {
  assert.deepEqual(ticks(mark([item('Tasse'), item('Tasse', { note: 'rot' })])), [true, false]);
});
test('several wishes with the same link: the one with the same name is named', () => {
  const mine = [item('Kissen', { url: `${SHOP}/set` }), item('Decke', { url: `${SHOP}/set` })];
  assert.equal(mark([item('Decke', { url: `${SHOP}/set` })], mine)[0].known.text, 'Steht schon auf deiner Liste: „Decke“');
});
test('an entry without a name is found by its link, never by its missing name', () => {
  const mine = [item('', { url: `${SHOP}/x` })];
  const items = mark([item('', { url: `${SHOP}/x` }), item('', { url: `${SHOP}/y` })], mine);
  assert.deepEqual(ticks(items), [false, true]);
  assert.equal(items[0].known.text, 'Steht schon auf deiner Liste: der gleiche Link');
  assert.equal(items[1].known, null);
});
test('further links in the note count as links of the wish', () => {
  const mine = [item('Teekanne', { url: `${SHOP}/a`, note: `Blau\nOder: Grün\nAuch: ${SHOP}/b` })];
  assert.deepEqual(ticks(mark([item('Grün', { url: `${SHOP}/b?gclid=1` })], mine)), [false]);
  const [part] = mark([item('Neu', { url: `${SHOP}/c`, note: `Auch: ${SHOP}/b` })], mine);
  assert.deepEqual([part.checked, part.known.text], [true, 'Einer der Links steht schon auf deiner Liste: „Teekanne“']);
  assert.equal(mark([item('X', { url: `${SHOP}/d`, note: `Siehe ${SHOP}/b` })], mine)[0].known, null);
  assert.equal(mark([item('X', { url: `${SHOP}/b` })], [item('Y', { note: `Siehe ${SHOP}/b` })])[0].known, null);
});
test('colours and sizes: another link or another name is another wish', () => {
  const mine = [item('Shirt blau M', { url: `${SHOP}/shirt?variant=1` }), item('Jacke', { url: 'https://www.amazon.de/dp/B0ABCD1234' })];
  const items = mark([item('Shirt blau L', { url: `${SHOP}/shirt?variant=2` }), item('Shirt rot M'), item('Jacke', { url: 'https://www.amazon.de/dp/B0ABCD1235' })], mine);
  assert.deepEqual(ticks(items), [true, true, true]);
  assert.deepEqual(items.map((i) => i.known?.same ?? null), [null, null, false]);
});
test('what has no tick anyway only gets the hint; a problem stays', () => {
  const items = mark([item('Kuschelsocken', { checked: false, done: true }), item('Kuschelsocken', { checked: false, problem: 'zu lang' })], OLD);
  assert.deepEqual(items.map((i) => [i.checked, i.off ?? null, i.known.same]), [[false, null, true], [false, null, true]]);
});

test('twice in the same text: the second one loses the tick, same link with another note and same name too', () => {
  const items = lines(`Blaue Decke ${SHOP}/d\nDecke, die warme ${SHOP}/d?utm_source=x\nTee\ntee!\nHülle ${SHOP}/1\nHülle ${SHOP}/2`);
  assert.deepEqual(ticks(items), [true, false, true, false, true, true]);
  assert.deepEqual(texts(items), [null, 'Doppelt, steht weiter oben schon: „Blaue Decke“', null, 'Doppelt, steht weiter oben schon: „Tee“', null,
    'Heißt wie „Hülle“ weiter oben, hat aber einen anderen Link.']);
});
test('two lines with the same name and different notes are two things, the hint says so', () => {
  const items = mark([item('Tasse', { note: 'rot' }), item('Tasse', { note: 'blau' }), item('Tasse', { note: 'Rot!' }), item('Tasse')]);
  assert.deepEqual(ticks(items), [true, true, false, false]);
  assert.equal(items[1].known.text, 'Heißt wie „Tasse“ weiter oben, hat aber eine andere Notiz.');
});
test('what is ticked off or a heading never takes the tick off the real one', () => {
  assert.deepEqual(ticks(lines('[x] Kissen\n[ ] Kissen')), [false, true]);
  assert.deepEqual(ticks(lines('Wunschliste\nwunschliste:\nTee\nDecke\nTee:')), [false, false, true, true, false]);
  assert.deepEqual(ticks(mark([item('Tee', { checked: false, heading: true }), item('Tee')])), [false, true]);
  assert.deepEqual(ticks(ai('[x] Kissen\n[ ] Kissen', [wish('Kissen', [1], { done: true }), wish('Kissen', [2])]).items), [false, true]);
});
test('one line with one link for two things: both keep the tick; the same thing twice does not', () => {
  const text = `Kissen und Decke ${SHOP}/set`;
  assert.deepEqual(ticks(ai(text, [wish('Kissen', [1], { links: [1] }), wish('Decke', [1], { links: [1] })]).items), [true, true]);
  assert.deepEqual(ticks(ai(text, [wish('Kissen', [1], { links: [1] }), wish('Kissen', [1], { links: [1] })]).items), [true, false]);
  assert.deepEqual(ticks(ai(`${SHOP}/set`, [wish('', [1], { links: [1] }), wish('', [1], { links: [1] })]).items), [true, false]);
  const colours = ai(`Kissen in rot und blau ${SHOP}/set`, [wish('Kissen', [1], { links: [1], note: 'rot' }), wish('Kissen', [1], { links: [1], note: 'blau' })]).items;
  assert.deepEqual(ticks(colours), [true, true]);
  assert.match(colours[1].known.text, /andere Notiz/);
  const set = ai(text, [wish('Kissen', [1], { links: [1] }), wish('Decke', [1], { links: [1] })]).items;
  assert.deepEqual(ticks(markKnown(mergeItems(set, 1), [])), [true]);
});
test('the same link pasted in two lines is the same wish, also below a common heading', () => {
  const { items } = ai(`Küche\nKanne ${SHOP}/set\ndie blaue ${SHOP}/set`, [wish('Kanne', [1, 2], { links: [1] }), wish('die blaue', [1, 3], { links: [2] })]);
  assert.deepEqual(ticks(items), [true, false]);
});
test('the list comes before the text, a real match before a mere hint', () => {
  const items = mark([item('Socken', { url: `${SHOP}/neu` }), item('Socken', { url: `${SHOP}/neu` }), item('Kuschelsocken'), item('Kuschelsocken')], [...OLD, item('Socken', { url: `${SHOP}/alt` })]);
  assert.deepEqual(items.map((i) => [i.checked, i.known.where, i.known.same]), [[true, 'list', false], [false, 'text', true], [false, 'list', true], [false, 'list', true]]);
});
test('known from the list and double in the text: the list is named', () => {
  const items = mark([item('Neu'), item('Neu', { url: `${SHOP}/kanne` })], OLD);
  assert.deepEqual([items[1].checked, items[1].known.where], [false, 'list']);
});
test('taking the tick off the first one by hand does not bring back the second one', () => {
  const items = mark([item('Schal'), item('Schal')]);
  Object.assign(items[0], { checked: false, off: false });
  markKnown(items, []);
  assert.deepEqual(items.map((i) => [i.checked, Boolean(i.known)]), [[false, false], [false, true]]);
});
test('the words above the list count what lost its tick', () => {
  assert.equal(knownSummary(mark([item('Kuschelsocken'), item('Teekanne aus Glas'), item('Neu'), item('Neu')], OLD)), '2 schon auf deiner Liste und 1 doppelt (ohne Haken)');
  assert.equal(knownSummary(mark([item('Neu'), item('Neu')], OLD)), '1 doppelt (ohne Haken)');
  assert.equal(knownSummary(mark([item('Handyhülle', { url: `${SHOP}/z` })], OLD)), '');
});

test('AI: entries and leftovers are compared, a leftover never gets a tick', () => {
  const { items, leftovers } = ai(`Kuschelsocken\nTeekanne ${SHOP}/kanne\nHallo\nBuch`, [wish('Kuschelsocken', [1]), wish('Buch', [4])], OLD);
  assert.deepEqual(ticks(items), [false, true]);
  assert.deepEqual(leftovers.map((l) => [l.checked, l.known?.text ?? null]), [[false, 'Steht schon auf deiner Liste: „Teekanne aus Glas“'], [false, null]]);
});
test('AI: the same link with another note gets no name of its own from the link', () => {
  const { items } = ai(`Decke ${SHOP}/blaue-warme-decke\nDecke weich ${SHOP}/blaue-warme-decke`, [wish('Decke', [1], { links: [1] }), wish('Decke', [2], { links: [2], note: 'weich' })]);
  assert.deepEqual(items.map((i) => [i.title, i.checked]), [['Decke', true], ['Decke', false]]);
});
test('a name changed by hand: the tick comes back if it is not the same any more, none is ever taken off', () => {
  const items = mark([item('Kuschelsocken'), item('Neu')], OLD);
  items[0].title = 'Kuschelsocken für Papa';
  items[1].title = 'Kuschelsocken';
  markKnown(items, OLD);
  assert.deepEqual(ticks(items), [true, true]);
  assert.deepEqual(texts(items), [null, 'Steht schon auf deiner Liste: „Kuschelsocken“']);
  items[0].title = 'Kuschelsocken';
  markKnown(items, OLD);
  assert.deepEqual(ticks(items), [true, true]);
});
test('a tick set by hand stays, one taken off by hand does not come back', () => {
  const items = mark([item('Kuschelsocken'), item('Kuschelsocken')], OLD);
  Object.assign(items[0], { checked: true, off: false });
  Object.assign(items[1], { checked: false, off: false });
  items.forEach((i) => { i.title = 'Anders'; });
  markKnown(items, OLD);
  assert.deepEqual(ticks(items), [true, false]);
});
test('a tick never comes back for something with a problem', () => {
  const items = mark([item('Kuschelsocken')], OLD);
  Object.assign(items[0], { title: 'Anders', problem: 'zu lang' });
  assert.deepEqual(ticks(markKnown(items, OLD)), [false]);
});
test('merging: something new into what is there keeps the tick and the hint, two known ones stay without', () => {
  const merged = (first, second) => {
    const { items } = ai(`${first}\n${second}`, [wish(first, [1]), wish(second, [2])], OLD);
    return markKnown(mergeItems(items, 1), OLD)[0];
  };
  const a = merged('Kuschelsocken', 'Schal');
  assert.deepEqual([a.checked, a.off, a.known.same, a.note], [true, false, true, 'Oder: Schal']);
  const b = merged('Kuschelsocken', 'Teekanne aus Glas');
  assert.deepEqual([b.checked, b.off, b.known.same], [false, true, true]);
  const c = merged('Schal', 'Kuschelsocken');
  assert.deepEqual([c.checked, c.known], [true, null]);
});
test('merging two that are the same in the text leaves one with a tick and without a hint', () => {
  const { items } = ai('Schal\nSchal', [wish('Schal', [1]), wish('Schal', [2])]);
  const [one] = markKnown(mergeItems(items, 1), []);
  assert.deepEqual([one.checked, one.known], [true, null]);
});
test('merging into something ticked off: what is the same as the result further down stays without a tick', () => {
  const { items } = ai('[x] Schal\nSchal\nSchal', [wish('Schal', [1], { done: true }), wish('Schal', [2]), wish('Schal', [3])]);
  assert.deepEqual(ticks(items), [false, true, false]);
  assert.deepEqual(ticks(markKnown(mergeItems(items, 1), [])), [true, false]);
});
test('merging the first one away: the other one has no reason to be without a tick any more', () => {
  const { items } = ai('Schal\nMütze\nMütze', [wish('Schal', [1]), wish('Mütze', [2]), wish('Mütze', [3])]);
  assert.deepEqual(ticks(items), [true, true, false]);
  const after = markKnown(mergeItems(items, 1), []);
  assert.deepEqual(after.map((i) => [i.title, i.checked, i.known]), [['Schal', true, null], ['Mütze', true, null]]);
});

test('second try after a lost answer: nothing that has arrived counts as "there already", nothing comes twice', () => {
  const state = [{ id: '1', owner_id: 'me', title: 'Kuschelsocken', url: null, price: null, note: null }];
  const before = ownWishes(state, 'me');
  const known = knownIds(state, 'me');
  const text = 'Kuschelsocken\nSchal\nMütze\nHandschuhe';
  const chosen = (mine) => lines(text, mine).filter((i) => i.checked).map((i) => ({ title: i.title, url: i.url, price: i.price, note: i.note || null }));
  const first = chosen(before);
  assert.deepEqual(first.map((r) => r.title), ['Schal', 'Mütze', 'Handschuhe']);
  state.push(...first.slice(0, 2).map((r, i) => ({ id: `n${i}`, owner_id: 'me', ...r })));
  const again = chosen(before);
  assert.deepEqual(again, first);
  assert.deepEqual(arrivedWishes(again, known, state, 'me').map((w) => w?.id ?? null), ['n0', 'n1', null]);
  assert.deepEqual(chosen(ownWishes(state, 'me')).map((r) => r.title), ['Handschuhe'], 'this is what must not be used for a second try');
});
test('a known wish ticked by hand is added again: the old one does not count as arrived', () => {
  const state = [{ id: '1', owner_id: 'me', title: 'Kuschelsocken', url: null, price: null, note: null }];
  const row = { title: 'Kuschelsocken', url: null, price: null, note: null };
  assert.deepEqual(arrivedWishes([row], knownIds(state, 'me'), state, 'me'), [null]);
});
test('import.js takes the own wishes once before the first try, and gives them to both kinds of import', () => {
  const source = read('./views/import.js');
  assert.match(source, /const mine = \(\) => before \|\| ownWishes\(state\.wishes, state\.me\.id\);/);
  assert.match(source, /if \(known\) await loadAll\(\);\s+else \{\s+before = mine\(\);\s+known = knownIds/);
  assert.equal(source.match(/\bbefore = /g).length, 3); // declared, taken, and the text before the cursor
  for (const call of ['parseLines(lines, mine())', 'checkAnswer(reply.answer, prepared, mine())', 'update, mine())']) assert.ok(source.includes(call), call);
});

test('secret: wishes the owner does not see, and those of others, never change anything', () => {
  for (const more of [{ deleted_at: 'x' }, { gifted_at: 'x' }, { owner_id: 'other' }]) {
    const wishes = [{ id: 'h', owner_id: 'me', title: 'Geheim', url: `${SHOP}/geheim`, note: `Auch: ${SHOP}/auch`, deleted_at: null, gifted_at: null, ...more }];
    const items = mark([item('Geheim'), item('X', { url: `${SHOP}/geheim` }), item('Y', { url: `${SHOP}/auch` })], ownWishes(wishes, 'me'));
    assert.deepEqual(ticks(items), [true, true, true], JSON.stringify(more));
    assert.deepEqual(texts(items), [null, null, null]);
  }
});
test('secret: whether a wish is reserved changes nothing, and nothing here can look at it or send anything', () => {
  const plain = { id: 'a', owner_id: 'me', title: 'Schal', url: null, note: null };
  const view = (w) => JSON.stringify(mark([item('Schal'), item('Neu')], ownWishes([w], 'me')).map(({ title, checked, known }) => ({ title, checked, known })));
  assert.equal(view({ ...plain, reserved_by: 'x', reservation: { id: 1 } }), view(plain));
  for (const file of ['./already.js', './once.js', './aisort.js', './aisortview.js', './views/import.js']) assert.ok(!/state\.reservations|reservationOf|\.reserved/.test(read(file)), file);
  assert.ok(!/fetch\(|invoke|import\(|supa\.js|store\.js|localStorage|console\./.test(read('./already.js').replace(/\/\/ .*/g, '')));
  assert.ok(!/mine|state\.wishes/.test(read('./aisortcall.js')));
});
test('the own wishes are only read, never changed', () => {
  const mine = OLD.map((w) => Object.freeze({ ...w }));
  mark([item('Kuschelsocken'), item('Kanne', { url: `${SHOP}/kanne` })], Object.freeze(mine));
});
test('1000 random lists: nothing vanishes, ticks only go for a reason, and every reason is said', () => {
  let seed = 5;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  const pick = (all) => all[rnd(all.length)];
  const one = () => item(pick(['Tee', 'tee!', 'Decke', 'Buch', '', 'Tasse']), { url: pick([null, null, `${SHOP}/a`, `${SHOP}/a/?gclid=1`, `${SHOP}/b`, SHOP]),
    note: pick(['', '', 'rot', 'blau', `Auch: ${SHOP}/b`]), checked: rnd(5) > 0 });
  for (let run = 0; run < 1000; run += 1) {
    const mine = Array.from({ length: rnd(4) }, one);
    const items = Array.from({ length: rnd(9) }, one);
    const before = items.map((i) => ({ ...i }));
    mark(items, mine);
    items.forEach((i, n) => {
      assert.deepEqual([i.title, i.url, i.note], [before[n].title, before[n].url, before[n].note]);
      assert.equal(i.checked, before[n].checked && !i.known?.same);
      assert.equal(Boolean(i.off), before[n].checked && !i.checked);
      if (i.known) assert.ok(i.known.text.length > 10);
      const [a, b] = [linkKey(i.url), nameKey(i.title)];
      const onList = mine.some((w) => (a && linkKey(w.url) === a) || (b && nameKey(w.title) === b && (!i.url || !w.url || i.url === w.url)));
      if (onList) assert.ok(i.known?.same && !i.checked);
      if (i.known?.same && i.known.where === 'text' && before[n].checked) assert.ok(before.slice(0, n).some((w) => w.checked));
    });
    const copy = ticks(items);
    markKnown(items, mine);
    assert.deepEqual(ticks(items), copy, 'marking again changes nothing');
  }
});
test('a big list is fast', () => {
  const start = performance.now();
  mark(Array.from({ length: 3000 }, (_, i) => item(`Wunsch ${i % 700}`, { url: `${SHOP}/${i % 900}` })), Array.from({ length: 2000 }, (_, i) => item(`Alt ${i}`, { url: `${SHOP}/alt/${i}` })));
  mark(Array.from({ length: 3000 }, () => item('Tee', { note: 'rot' })), []);
  assert.ok(performance.now() - start < 2000, `${performance.now() - start} ms`);
});
console.log(`already: ${passed}/${passed} passed`);
