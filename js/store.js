// App state: everything this person may see, kept fresh via Supabase Realtime.
import { sb, suffix } from './supa.js';
import { refusePersonal } from './ownlink.js';
import { sortWishes } from './listview.js';
import { orJoin } from './orgroup.js';
import { removeImages } from './images.js';
import { langOf, localize } from './trtext.js';
import { t } from './i18n.js';
import { catchUp, readerFill, translateFields, translateRows, withKeptHere } from './translate.js';

export const state = {
  me: null,
  persons: [],
  circles: [],
  members: [],
  wishes: [],
  reservations: [],
  messages: [],
  gifts: [], // ideas for others (016_gifts.sql); never one for me
  pots: [], // shared costs of ideas and reserved wishes (017_costs.sql); never one for a present for me
  loaded: false,
};

const listeners = new Set();
export function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function emit() {
  for (const fn of listeners) fn();
}

function must({ data, error }) {
  if (error) throw error;
  return data;
}

// ---------- translations (018_translate.sql, js/trtext.js) ----------
// What others write is shown in my language; my own texts as I wrote them. The rows as loaded stay in `raw`, so that
// "Original" can show the text as written again. Without 018 on the server everything works as before.
const TR_FIELDS = { wishes: ['title', 'note'], messages: ['body'], gifts: ['title', 'note'] };
const raw = { wishes: [], messages: [], gifts: [] };
const originals = new Set(); // `${kind}:${id}` the reader wants to see as written
let trReady = null; // null: not known yet, true: 018 is there, false: not yet
export const canTranslate = () => trReady === true;

function showAll() {
  const lang = langOf(state.me);
  const view = (kind, row, author) => (author === state.me?.id ? row
    : localize(withKeptHere(kind, row, TR_FIELDS[kind]), TR_FIELDS[kind], lang, originals.has(`${kind}:${row.id}`)));
  state.wishes = raw.wishes.map((w) => view('wishes', w, w.owner_id));
  state.messages = raw.messages.map((m) => view('messages', m, m.author_id));
  state.gifts = raw.gifts.map((g) => view('gifts', g, g.created_by));
}

// The query with the columns of 018, and without them if the server does not know them yet.
async function withTr(build, columns, extra) {
  if (trReady !== false) {
    const res = await build(`${columns}, ${extra}`);
    if (!res.error) return { ...res, tr: true };
  }
  return { ...(await build(columns)), tr: false };
}

// A chat per group (023, messages.circle_id; js/chatgroups.js): null not known yet, true there, false not yet on the server.
let circleChat = null;
export const chatByCircle = () => circleChat === true;
async function withCircle(load) {
  if (circleChat !== false) {
    const res = await load(', circle_id');
    if (!res.error) { circleChat = true; return res; }
  }
  const res = await load('');
  if (!res.error) circleChat = false;
  return res;
}

export async function loadAll() {
  const [persons, circles, members, wishes, reservations, messages, gifts, pots, giftTr] = await Promise.all([
    withTr((cols) => sb.from('persons').select(cols).order('created_at'), 'id, display_name, is_admin, created_at, photo_path', 'lang'),
    sb.from('circles').select('id, name, created_at').order('created_at'),
    sb.from('circle_members').select('circle_id, person_id'),
    sb.from('wishes').select('*').order('created_at'),
    sb.from('reservations').select('id, wish_id, reserved_by, created_at'),
    withCircle((more) => withTr((cols) => sb.from('messages').select(cols).order('created_at', { ascending: false }).limit(1000),
      `id, list_owner_id, author_id, body, reply_to, wish_id, created_at${more}`, 'tr')),
    sb.rpc('gift_list'),
    sb.rpc('pot_list'),
    trReady === false ? { data: [] } : sb.rpc('gift_tr_list'),
  ]);
  state.persons = must(persons);
  trReady = persons.tr;
  state.circles = must(circles);
  state.members = must(members);
  raw.wishes = sortWishes(must(wishes)); // also for places without a choice of sorting, like the chat
  state.reservations = must(reservations);
  raw.messages = must(messages).reverse();
  const giftTrs = new Map((giftTr.error ? [] : giftTr.data || []).map((row) => [row.id, row.tr]));
  // without 016 on the server there are simply no ideas yet
  raw.gifts = (gifts.error ? [] : gifts.data || []).map((g) => ({ ...g, tr: giftTrs.get(g.id) ?? null }));
  state.pots = pots.error ? [] : pots.data || []; // the same for 017
  const me = state.persons.find((p) => p.id === state.me?.id);
  if (me) state.me = me;
  showAll();
  state.loaded = true;
  emit();
  catchUpSoon();
  readSoon();
}

// Who reads English gets the texts of others that came without a translation translated on this device (js/trread.js).
function readSoon() {
  if (!canTranslate() || langOf(state.me) !== 'en') return;
  const others = (rows, by) => rows.filter((row) => row[by] !== state.me.id);
  readerFill({ wishes: others(raw.wishes, 'owner_id'), messages: others(raw.messages, 'author_id'), gifts: others(raw.gifts, 'created_by') },
    TR_FIELDS).then((added) => { if (added) { showAll(); emit(); } }, (e) => console.warn('reading translation failed', e?.message));
}

let reloadTimer;
function scheduleReload() {
  clearTimeout(reloadTimer);
  reloadTimer = setTimeout(() => loadAll().catch((e) => console.warn('reload failed', e)), 200);
}

// One row per person that only says "something you may see has changed" (supabase/migrations/010_pulses.sql).
// Never follow the tables themselves: Realtime tells everyone about deleted rows, whatever the access rules say.
let channel;
export function startRealtime() {
  if (channel) return;
  channel = sb.channel('wunschliste-live')
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'pulses' }, scheduleReload)
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') scheduleReload();
    });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) scheduleReload();
  });
  addEventListener('online', scheduleReload);
  // Nobody gets a pulse for what others do to their list (e.g. their own wish marked as gifted),
  // so refresh once a minute while the app is open.
  setInterval(() => { if (!document.hidden) scheduleReload(); }, 60000);
}

// ---------- selectors ----------

export function person(id) {
  return state.persons.find((p) => p.id === id);
}

export function nameOf(id) {
  if (id === state.me?.id) return t('Du');
  return person(id)?.display_name || t('Jemand aus einer anderen Gruppe'); // not in any of my circles (any more)
}

export function others() {
  return state.persons.filter((p) => p.id !== state.me?.id);
}

export function circlesOf(personId) {
  const ids = state.members.filter((m) => m.person_id === personId).map((m) => m.circle_id);
  return state.circles.filter((c) => ids.includes(c.id));
}

export function openWishesOf(personId) {
  return state.wishes.filter((w) => w.owner_id === personId && !w.deleted_at && !w.gifted_at);
}

export function reservationOf(wishId) {
  return state.reservations.find((r) => r.wish_id === wishId);
}

export function messagesOf(listOwnerId) {
  return state.messages.filter((m) => m.list_owner_id === listOwnerId);
}

const SEEN_KEY = `wunschliste-seen${suffix}`;
function seenMap() {
  try { return JSON.parse(localStorage.getItem(SEEN_KEY)) || {}; } catch { return {}; }
}
export function markChatSeen(listOwnerId) {
  const map = seenMap();
  map[listOwnerId] = new Date().toISOString();
  localStorage.setItem(SEEN_KEY, JSON.stringify(map));
}
export const seenAt = (listOwnerId) => seenMap()[listOwnerId] || '1970-01-01';
export function unreadCount(listOwnerId) {
  const seen = seenAt(listOwnerId);
  return messagesOf(listOwnerId).filter((m) => m.author_id !== state.me?.id && m.created_at > seen).length;
}
export function totalUnread() {
  return others().reduce((sum, p) => sum + unreadCount(p.id), 0);
}

// Ideas for this person that I may see, in the order they were noted.
export function giftsFor(personId) {
  return state.gifts.filter((g) => g.recipient_id === personId);
}

// Circles this person and I are both in: an idea belongs to one of them.
export function sharedCircles(personId) {
  const mine = new Set(state.members.filter((m) => m.person_id === state.me?.id).map((m) => m.circle_id));
  return circlesOf(personId).filter((c) => mine.has(c.id));
}

// The shared costs of an idea or of a reserved wish, if someone noted them.
export function potOfGift(giftId) {
  return state.pots.find((p) => p.gift_id === giftId);
}
export function potOfWish(wishId) {
  return state.pots.find((p) => p.wish_id === wishId);
}

export function messageById(id) {
  return state.messages.find((m) => m.id === id);
}

export function wishById(id) {
  return state.wishes.find((w) => w.id === id);
}

// One entry per chat I may read, newest activity first.
export function chatSummaries() {
  return others().map((p) => {
    const list = messagesOf(p.id);
    return { person: p, last: list[list.length - 1] || null, unread: unreadCount(p.id), count: list.length };
  }).sort((a, b) => (b.last?.created_at || '').localeCompare(a.last?.created_at || '')
    || a.person.display_name.localeCompare(b.person.display_name, 'de'));
}

// ---------- actions ----------

async function act(promise) {
  must(await promise);
  await loadAll();
}

// The wish is saved by now. If only reloading fails, that must not look like a failure: trying again would add it twice.
// On a bad connection supabase-js keeps trying for 7 seconds; nobody has to wait for that in front of the form.
function reloadAfterAdding() {
  const reload = loadAll().catch((e) => console.warn('reload failed', e));
  return Promise.race([reload, new Promise((resolve) => setTimeout(resolve, 2000))]);
}

// Others read these texts. Every form has asked before, this is the last barrier.
const checkWish = ({ title, url, price, note }) => refusePersonal(title, url, price, note);

// ---------- translating what I save (js/translate.js waits at most a few seconds, then it is saved without) ----------
const texts = (fields, names) => Object.fromEntries(names.filter((n) => n in fields).map((n) => [n, fields[n] ?? '']));
const trOf = async (fields) => (canTranslate() ? translateFields(fields) : null);

// A changed row: only the changed texts are translated. Returns the whole new tr, or null to leave it to the server,
// which then drops the translations of the changed texts (keep_tr_fresh) and they are caught up on later.
async function changedTr(old, fields, names) {
  const changed = texts(fields, names.filter((n) => n in fields && (fields[n] ?? '') !== (old?.[n] ?? '')));
  if (!canTranslate() || !Object.keys(changed).length) return null;
  const tr = await translateFields(changed);
  if (!tr) return null;
  const kept = { ...(old?.tr || {}) };
  for (const name of Object.keys(changed)) delete kept[name];
  return { ...kept, ...tr };
}

// Texts I wrote before 018 or that were saved without a translation: translated now, a few at a time, each row at most
// once per visit, never while saving. Only my own rows; messages only as long as tr is empty (message_set_tr).
const tried = new Set();
let catchUpAt = 0;
function catchUpSoon() {
  if (!canTranslate() || !state.me || Date.now() - catchUpAt < 10 * 60_000) return;
  catchUpAt = Date.now();
  setTimeout(() => catchUpMine().catch((e) => console.warn('catch-up failed', e?.message)), 3000);
}
async function catchUpMine() {
  const me = state.me.id;
  const fresh = (kind) => (row) => {
    const key = `${kind}:${row.id}:${TR_FIELDS[kind].map((n) => row[n] ?? '').join('|')}`;
    if (tried.has(key)) return false;
    tried.add(key);
    return true;
  };
  const merged = (row, tr) => ({ ...(row.tr || {}), ...tr });
  let saved = 0;
  saved += await catchUp(raw.wishes.filter((w) => w.owner_id === me && !w.deleted_at).filter(fresh('wishes')), TR_FIELDS.wishes,
    async (row, tr) => must(await sb.from('wishes').update({ tr: merged(row, tr) }).eq('id', row.id)));
  saved += await catchUp(raw.messages.filter((m) => m.author_id === me && !m.tr).filter(fresh('messages')), TR_FIELDS.messages,
    async (row, tr) => must(await sb.rpc('message_set_tr', { message: row.id, tr })));
  saved += await catchUp(raw.gifts.filter((g) => g.created_by === me).filter(fresh('gifts')), TR_FIELDS.gifts,
    async (row, tr) => must(await sb.rpc('gift_set_tr', { gift: row.id, tr: merged(row, tr) })));
  if (saved) scheduleReload();
}

export const actions = {
  addWish: async (fields) => {
    checkWish(fields);
    const tr = await trOf(texts(fields, TR_FIELDS.wishes));
    must(await sb.from('wishes').insert({ ...fields, ...(tr ? { tr } : {}), owner_id: state.me.id }));
    await reloadAfterAdding();
  },
  addWishes: async (rows) => {
    rows.forEach(checkWish);
    const trs = canTranslate()
      ? await translateRows(rows.map((row, i) => ({ key: `w${i}`, fields: texts(row, TR_FIELDS.wishes) })), 20_000) : new Map();
    const created = must(await sb.from('wishes')
      .insert(rows.map((row, i) => ({ ...row, ...(trs.get(`w${i}`) ? { tr: trs.get(`w${i}`) } : {}), owner_id: state.me.id })))
      .select('id, title, url, price'));
    await reloadAfterAdding();
    return created;
  },
  updateWish: async (id, fields) => {
    checkWish(fields);
    const tr = await changedTr(raw.wishes.find((w) => w.id === id), fields, TR_FIELDS.wishes);
    await act(sb.from('wishes').update(tr ? { ...fields, tr } : fields).eq('id', id));
  },
  // The own list in this order; ids that are not mine or not there any more are ignored.
  reorderWishes: (ids) => act(sb.rpc('reorder_wishes', { ids })),
  deleteWish: (id) => act(sb.rpc('delete_wish', { wish: id })),
  // Several at once ("Noch aktuell?"), one after the other and one reload. Resolves with how many could not be removed.
  deleteWishes: async (ids) => {
    let failed = 0;
    for (const id of ids) if ((await sb.rpc('delete_wish', { wish: id })).error) failed += 1;
    await loadAll();
    return failed;
  },
  // "This or that" (015): make own wishes options of one group, in one statement. Resolves with the group id.
  // A new option can also be added with addWish({ ...fields, or_group }).
  joinOr: async (ids) => {
    const mine = state.wishes.filter((w) => w.owner_id === state.me.id);
    const { group, ids: all } = orJoin(mine, ids, crypto.randomUUID());
    await act(sb.from('wishes').update({ or_group: group }).in('id', all));
    return group;
  },
  leaveOr: (id) => act(sb.from('wishes').update({ or_group: null }).eq('id', id)),
  reserve: (wishId) => act(sb.from('reservations').insert({ wish_id: wishId, reserved_by: state.me.id })),
  release: (reservationId) => act(sb.from('reservations').delete().eq('id', reservationId)),
  setGifted: (wishId, gifted) => act(sb.rpc('set_gifted', { wish: wishId, gifted })),
  // extra: { reply_to, wish_id } (both optional). Resolves with the new message id.
  sendMessage: async (listOwnerId, body, extra = {}) => {
    refusePersonal(body);
    const tr = await trOf({ body });
    const row = must(await sb.from('messages')
      .insert({ list_owner_id: listOwnerId, author_id: state.me.id, body, ...extra, ...(tr ? { tr } : {}) })
      .select('id').single());
    await loadAll();
    return row.id;
  },
  deleteMessage: (id) => act(sb.from('messages').delete().eq('id', id)),
  // Gift ideas: only through the functions of 016. fields: { title, url, price, note, image_paths }.
  // The translation goes on after the idea is there (gift_set_tr); if that fails, it is caught up on later.
  addGift: async (circle, recipient, fields) => {
    checkWish(fields);
    const translating = trOf(texts(fields, TR_FIELDS.gifts));
    const id = must(await sb.rpc('gift_add', { circle, recipient, ...fields }));
    const tr = await translating;
    if (tr && id) await sb.rpc('gift_set_tr', { gift: id, tr });
    await reloadAfterAdding();
  },
  updateGift: async (gift, fields) => {
    checkWish(fields);
    const translating = changedTr(raw.gifts.find((g) => g.id === gift), fields, TR_FIELDS.gifts);
    must(await sb.rpc('gift_update', { gift, ...fields }));
    const tr = await translating;
    if (tr) await sb.rpc('gift_set_tr', { gift, tr });
    await loadAll();
  },
  // The idea first; its pictures after, so a failed delete loses nothing.
  deleteGift: async (gift) => {
    const paths = state.gifts.find((g) => g.id === gift)?.image_paths || [];
    await act(sb.rpc('gift_delete', { gift }));
    removeImages(paths).catch(() => {});
  },
  buyGift: (gift, buy) => act(sb.rpc('gift_buy', { gift, buy })),
  giftGiven: (gift, gifted) => act(sb.rpc('gift_gifted', { gift, gifted })),
  // Shared costs (017). The payer notes the total, then who is in and fixed amounts; anyone in ticks off "paid".
  // Several calls, in an order that never breaks the rule "fixed amounts <= total" on the way: out and back to an equal
  // part first, then the total, then who is new, then the fixed amounts. amounts: [{ person, cents }] (cents null: equal).
  savePot: async ({ pot = null, gift = null, wish = null, total, payerIn, join = [], leave = [], amounts = [] }) => {
    const call = async (name, args) => must(await sb.rpc(name, args));
    if (pot) {
      for (const person of leave) await call('share_join', { pot, person, take_part: false });
      for (const { person } of amounts) if (!join.includes(person)) await call('share_cents', { pot, person, cents: null });
    }
    const id = await call('pot_set', { gift, wish, total_cents: total, payer_in: payerIn });
    for (const person of join) await call('share_join', { pot: id, person, take_part: true });
    for (const { person, cents } of amounts) if (cents != null) await call('share_cents', { pot: id, person, cents });
    await loadAll();
  },
  deletePot: (pot) => act(sb.rpc('pot_delete', { pot })),
  joinPot: (pot, takePart) => act(sb.rpc('share_join', { pot, person: state.me.id, take_part: takePart })),
  settleShare: (pot, person, settled) => act(sb.rpc('share_settled', { pot, person, settled })),
  // The language I read what others write in (018), for me on every device.
  setLang: (lang) => act(sb.rpc('set_my_lang', { lang })),
  // "Original" under a translated text, and back. Only on this screen, nothing is saved.
  showOriginal: (kind, id, on) => {
    originals[on ? 'add' : 'delete'](`${kind}:${id}`);
    showAll();
    emit();
  },
};
