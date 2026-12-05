// Stand-in for the Supabase library: invented people and wishes, pictures drawn here, no network.
const P = (id, display_name, is_admin = false) => ({ id, display_name, is_admin, created_at: '2026-01-01' });
const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
const svg = (w, h, body) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#fff"/>${body}</svg>`)}`;
const PIC = {
  jacket: svg(600, 900, '<path d="M200 110h200l90 90 60 330-90 20-40-200v440H180V350l-40 200-90-20 60-330z" fill="#2f5d46"/><path d="M300 110v680" stroke="#1d3b2c" stroke-width="10"/><circle cx="300" cy="90" r="62" fill="#24493a"/>'),
  game: svg(900, 620, '<rect x="130" y="90" width="640" height="440" rx="18" fill="#c8452e"/><circle cx="300" cy="310" r="90" fill="#ffe3a3"/><rect x="430" y="220" width="260" height="46" fill="#fff"/><rect x="430" y="300" width="200" height="30" fill="#ffc9bd"/>'),
  kettle: svg(700, 760, '<path d="M180 330h300l50 330H130z" fill="#9cc7d4"/><path d="M530 380c120 0 120 180 10 180" fill="none" stroke="#5f93a3" stroke-width="30"/><rect x="250" y="250" width="160" height="60" rx="20" fill="#5f93a3"/>'),
  lamp: svg(800, 800, '<rect x="90" y="330" width="620" height="90" rx="40" fill="#3b3f4a"/><circle cx="400" cy="375" r="130" fill="#59606f"/><circle cx="400" cy="375" r="78" fill="#ffe97a"/>'),
  socks: svg(600, 900, '<path d="M170 90h150v420l180 190c60 70-10 150-100 110L160 640z" fill="#b5547a"/><path d="M170 90h150v90H170z" fill="#f3c6d7"/>'),
  mill: svg(600, 900, '<rect x="180" y="420" width="240" height="380" rx="20" fill="#8a5a36"/><path d="M160 420c0-120 280-120 280 0z" fill="#c9c9c9"/><path d="M300 330V220h170" stroke="#666" stroke-width="26" fill="none"/><circle cx="470" cy="210" r="40" fill="#8a5a36"/>'),
  bag: svg(620, 860, '<rect x="130" y="190" width="360" height="560" rx="90" fill="#2c6e8f"/><rect x="190" y="440" width="240" height="230" rx="30" fill="#215571"/><path d="M230 190c0-110 160-110 160 0" fill="none" stroke="#215571" stroke-width="28"/>'),
  book: svg(620, 800, '<rect x="130" y="90" width="360" height="620" rx="10" fill="#e0a52c"/><rect x="190" y="180" width="240" height="60" fill="#fff"/><circle cx="310" cy="450" r="110" fill="#b8801a"/>'),
  vase: svg(500, 900, '<path d="M190 150h120c0 160 110 220 110 420 0 160-80 250-170 250S80 730 80 570c0-200 110-260 110-420z" fill="#6a58a8"/>'),
  umbrella: svg(820, 820, '<path d="M90 430c0-420 640-420 640 0z" fill="#d23c5a"/><path d="M410 430v280c0 80-110 80-110 0" fill="none" stroke="#333" stroke-width="24"/>'),
  bell: svg(700, 640, '<path d="M150 420c0-300 400-300 400 0z" fill="#d8b24a"/><rect x="120" y="420" width="460" height="46" rx="20" fill="#a5822b"/>'),
  hat: svg(760, 640, '<path d="M150 430c0-340 460-340 460 0z" fill="#3f7f5f"/><rect x="120" y="420" width="520" height="90" rx="40" fill="#2d5d45"/><circle cx="380" cy="130" r="56" fill="#e8efe9"/>'),
};
const T = '2026-11-29T18:00:00+00:00';
const list = (owner, rows) => rows.map(([title, price, pic, extra], i) => ({ id: `${owner}-${i}`, owner_id: owner, title, price, url: i % 3 ? null : 'https://shop.example/artikel',
  note: null, favorite: false, image_paths: pic ? [pic] : [], image_path: null, deleted_at: null, gifted_at: null, created_at: T, position: i, ...extra }));
const wishes = [
  ...list('p2', [['Wanderjacke, wasserdicht', '89 €', 'jacket', { favorite: true, note: 'Gern in Dunkelgrün, Größe M.' }], ['Wandersocken aus Wolle', '14,90 €', 'socks'], ['Brettspiel für vier', '34,90 €', 'game'],
    ['Teekanne aus Glas', '24 €', 'kettle'], ['Teesieb', null, null], ['Kopflampe', 'ab 20 €', 'lamp', { favorite: true }], ['Kaffeemühle mit Kurbel', '45 €', 'mill'], ['Rucksack, 25 Liter', '60-80 €', 'bag'],
    ['Kochbuch Suppen', '19,95 €', 'book'], ['Vase in Lila', '30 €', 'vase'], ['Regenschirm', '25 €', 'umbrella', { favorite: true }], ['Fahrradklingel', '9,50 €', 'bell'], ['Wollmütze', '18 €', 'hat'], ['Notizbuch, kariert', '7 €', null]]),
  ...list('p1', [['Kopfhörer mit Bügel', '79 €', 'lamp', { favorite: true, note: 'Am liebsten schwarz' }], ['Kaffeemühle mit Kurbel', '45 €', 'mill'], ['Brettspiel für zwei', '20-30 €', 'game'], ['Rucksack für die Uni', '65 €', 'bag', { favorite: true }],
    ['Wollmütze', '18 €', 'hat'], ['Wollschal', '22 €', null], ['Regenschirm', '25 €', 'umbrella'], ['Kochbuch', '19,95 €', 'book'], ['Fahrradklingel', '9,50 €', 'bell'], ['Vase', '30 €', 'vase'], ['Teekanne', '24 €', 'kettle'], ['Socken', '8 €', 'socks']]),
  ...list('p3', [['Regenjacke', '70 €', 'jacket'], ['Lesebuch', '15 €', 'book', { favorite: true }], ['Klingel', '9 €', 'bell'], ['Laterne', '20 €', 'lamp']]),
  ...list('p4', [['Kuschelsocken', '12 €', 'socks'], ['Vase', '30 €', 'vase'], ['Mütze', '18 €', 'hat']]),
];
const DB = { persons: [P('p1', 'Robin', true), P('p2', 'Zora'), P('p3', 'Kasimir'), P('p4', 'Filippa')], circles: [{ id: 'c1', name: 'Testgruppe', created_at: '' }],
  circle_members: ['p1', 'p2', 'p3', 'p4'].map((person_id) => ({ circle_id: 'c1', person_id })), wishes,
  reservations: [['p2-2', 'p1'], ['p2-3', 'p3'], ['p2-8', 'p4'], ['p3-0', 'p1'], ['p4-0', 'p3']].map(([wish_id, reserved_by], i) => ({ id: `r${i}`, wish_id, reserved_by, created_at: T })),
  messages: [['p2', 'p3', 'Wer nimmt die Wanderjacke?', 50, 'p2-0'], ['p2', 'p1', 'Ich habe das Brettspiel.', 42], ['p2', 'p4', 'Dann legen wir bei der Jacke zusammen, oder?', 30], ['p2', 'p3', 'Super, bin dabei.', 5], ['p3', 'p4', 'Regenjacke in Blau?', 180]]
    .map(([list_owner_id, author_id, body, min, wish_id], i) => ({ id: `m${i}`, list_owner_id, author_id, body, reply_to: null, wish_id: wish_id || null, created_at: ago(min) })).reverse(),
  devices: [{ person_id: 'p1' }] };
// ?data=... makes special lists
const Q = new URLSearchParams(location.search), D = Q.get('data') || '';
if (D.includes('nopos')) DB.wishes.forEach((w) => { delete w.position; });
if (D.includes('nullpos')) DB.wishes.forEach((w) => { w.position = null; });
if (D.includes('shuffle')) DB.wishes.sort((a, b) => (a.id + 'x').split('').reverse().join('').localeCompare((b.id + 'x').split('').reverse().join('')));
if (D.includes('ownres')) DB.reservations.push({ id: 'rx', wish_id: 'p1-0', reserved_by: 'p2', created_at: T }, { id: 'ry', wish_id: 'p1-3', reserved_by: 'p3', created_at: T });
if (D.includes('nores')) DB.reservations.length = 0;
if (D.includes('allres')) DB.wishes.filter((w) => w.owner_id === 'p2').forEach((w, i) => { if (!DB.reservations.some((r) => r.wish_id === w.id)) DB.reservations.push({ id: 'a' + i, wish_id: w.id, reserved_by: i % 2 ? 'p3' : 'p1', created_at: T }); });
if (D.includes('mineall')) DB.wishes.filter((w) => w.owner_id === 'p2').forEach((w, i) => { if (!DB.reservations.some((r) => r.wish_id === w.id)) DB.reservations.push({ id: 'b' + i, wish_id: w.id, reserved_by: 'p1', created_at: T }); });
if (D.includes('dollar')) DB.wishes.filter((w) => w.owner_id === 'p2').slice(0, 2).forEach((w) => { w.price = '5 $'; });
if (D.includes('one')) DB.wishes = DB.wishes.filter((w) => w.id.endsWith('-0')); if (D.includes('none')) DB.wishes = [];
if (D.includes('long')) Object.assign(DB.wishes.find((w) => w.id === 'p2-1'), { title: 'Donaudampfschifffahrts'.repeat(5), price: 'ungefähr zwischen 20 und 30 €', note: 'x'.repeat(300), url: 'https://ein-sehr-langer-name-fuer-einen-shop.example/x' });
if (D.includes('html')) DB.wishes.find((w) => w.id === 'p2-1').title = '<b>fett</b><img src=x onerror=window.__x=1>';
if (D.includes('htmlfirst')) DB.wishes.find((w) => w.id === 'p2-1').favorite = true, DB.wishes.find((w) => w.id === 'p2-0').favorite = false;
if (D.includes('longname')) DB.persons[3].display_name = 'Maximiliane-Theresa';
if (D.includes('many')) for (let i = 5; i < 14; i += 1) { DB.persons.push({ ...DB.persons[1], id: 'p' + i, display_name: 'Person ' + i }); DB.circle_members.push({ circle_id: 'c1', person_id: 'p' + i }); }
if (D.includes('owntalk')) DB.messages.unshift({ id: 'own', list_owner_id: 'p1', author_id: 'p3', body: 'GEHEIM', reply_to: null, wish_id: 'p1-0', created_at: ago(1) });
if (D.includes('deleted')) { Object.assign(DB.wishes.find((w) => w.id === 'p2-2'), { deleted_at: T }); Object.assign(DB.wishes.find((w) => w.id === 'p2-3'), { gifted_at: T }); }

// Like the server: only the own reservations can be given back, nothing there is no error, and a wish its owner has
// deleted goes with the last reservation. __slow = ms an answer takes, __fail = no connection.
window.__released = [];
function table(name) {
  let one = false, remove = false, id = null;
  const run = async () => {
    if (remove && name === 'reservations') {
      window.__released.push(id);
      if (window.__slow) await new Promise((r) => setTimeout(r, window.__slow));
      if (window.__fail) return { data: null, error: { message: 'TypeError: Failed to fetch' } };
      const row = DB.reservations.find((r) => r.id === id && r.reserved_by === 'p1');
      if (row) DB.reservations = DB.reservations.filter((r) => r !== row);
      const at = row ? DB.wishes.findIndex((w) => w.id === row.wish_id && w.deleted_at) : -1;
      if (at >= 0) DB.wishes.splice(at, 1);
      return { data: null, error: null };
    }
    return { data: structuredClone(one ? (DB[name] || [])[0] || null : DB[name] || []), error: null };
  };
  const b = { then: (a, r) => run().then(a, r) };
  for (const k of ['select', 'order', 'limit', 'update']) b[k] = () => b;
  b.insert = (row) => { if (name === 'reservations') DB.reservations.push({ id: 'n' + DB.reservations.length, created_at: T, ...row }); return b; };
  b.delete = () => { remove = true; return b; };
  b.eq = (k, v) => { id = v; return b; };
  for (const k of ['single', 'maybeSingle']) b[k] = () => { one = true; return b; };
  return b;
}
const channel = { on: () => channel, subscribe: () => channel };
export const createClient = () => ({
  auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }) }, rpc: async (name) => ({ data: { admin_people: DB.persons.map((p) => ({ ...p, devices: 1, has_link: true })), admin_join_list: { links: [], requests: [] } }[name] ?? null, error: null }),
  from: table, channel: () => channel, functions: { invoke: async () => ({ data: null, error: null }) },
  storage: { from: () => ({ createSignedUrl: async (path) => ({ data: { signedUrl: PIC[path] }, error: null }) }) },
});
// or-groups (015): options of one wish
for (const [id, g] of [['p2-3', 'g1'], ['p2-4', 'g1'], ['p1-4', 'g2'], ['p1-5', 'g2']]) DB.wishes.find((w) => w.id === id).or_group = g;
// some wishes have two pictures, so that the "+1" is there
for (const id of ['p2-2', 'p2-3', 'p1-1', 'p2-0']) { const w = DB.wishes.find((x) => x.id === id); if (w) w.image_paths = [...w.image_paths, 'book']; }
window.__db = DB; window.__pic = PIC;
