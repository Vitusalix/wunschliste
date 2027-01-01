// App state: everything this person may see, kept fresh via Supabase Realtime. Reading it: js/storeread.js,
// changing it: js/actions.js; both are exported from here too, so the views import everything from this file.
import { sb } from './supa.js';
import { sortWishes } from './listview.js';
import { langOf, localize } from './trtext.js';
import { readerFill, withKeptHere } from './translate.js';
import { catchUpSoon } from './actions.js';
import { isVoiceOnly } from './voice.js';
import { setPeople } from './tones.js';

export * from './storeread.js';
export { actions } from './actions.js';


export const state = {
  me: null,
  persons: [],
  circles: [],
  members: [],
  wishes: [],
  reservations: [],
  messages: [],
  direct: [], // chats between me and one other person (031, js/direct.js), oldest first
  gifts: [], // ideas for others (016_gifts.sql); never one for me
  pots: [], // shared costs of ideas and reserved wishes (017_costs.sql); never one for a present for me
  caretakers: [], // { child_id, person_id }: who looks after the list of someone without a phone (025)
  news: [], // notes from the admins to everyone, newest first (026, js/views/news.js)
  bought: [], // { reservation_id, gift_id, bought_at }: what I ticked off as bought, mine alone (027, js/shopping.js)
  myPrices: [], // { reservation_id, gift_id, cents }: what a present really costs me, mine alone (029)
  myBudget: null, // cents I want to spend on Christmas, mine alone (029); null: none set
  personBudgets: {}, // { [recipient id]: cents } what I want to spend on one person (029, Vitus 08.12.)
  loaded: false,
};

const listeners = new Set();
export function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function emit() {
  for (const fn of listeners) fn();
}

export function must({ data, error }) {
  if (error) throw error;
  return data;
}

// ---------- translations (018_translate.sql, js/trtext.js) ----------
// What others write is shown in my language; my own texts as I wrote them. The rows as loaded stay in `raw`, so that
// "Original" can show the text as written again. Without 018 on the server everything works as before.
export const TR_FIELDS = { wishes: ['title', 'note'], messages: ['body'], gifts: ['title', 'note'], news: ['body'], direct: ['body'] };
export const raw = { wishes: [], messages: [], gifts: [], news: [], direct: [] };
export const originals = new Set(); // `${kind}:${id}` the reader wants to see as written
let trReady = null; // null: not known yet, true: 018 is there, false: not yet
export const canTranslate = () => trReady === true;

export function showAll() {
  const lang = langOf(state.me);
  const view = (kind, row, author) => (author === state.me?.id ? row
    : localize(withKeptHere(kind, row, TR_FIELDS[kind]), TR_FIELDS[kind], lang, originals.has(`${kind}:${row.id}`)));
  state.wishes = raw.wishes.map((w) => view('wishes', w, w.owner_id));
  state.messages = raw.messages.map((m) => view('messages', m, m.author_id));
  state.direct = raw.direct.map((m) => view('direct', m, m.author_id));
  state.gifts = raw.gifts.map((g) => view('gifts', g, g.created_by));
  state.news = raw.news.map((n) => view('news', n, n.author_id));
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

// Voice messages (030, messages.audio_path/audio_ms): null not known yet, true there, false not yet on the server.
let voiceCols = null;
export const canVoice = () => voiceCols === true;
async function withVoice(load) {
  if (voiceCols !== false) {
    const res = await load(', audio_path, audio_ms');
    if (!res.error) { voiceCols = true; return res; }
  }
  const res = await load('');
  if (!res.error) voiceCols = false;
  return res;
}

// Whether the server knows chats between two people (031).
let directReady = false;
export const canDirect = () => directReady;

// Whether the server knows children and caretakers (025); before that nobody can be made one.
let careReady = false;
export const canCare = () => careReady;

// Whether the server knows news (026).
let newsReady = false;
export const canNews = () => newsReady;

// Whether the server knows "bought" (027): without it the shopping list shows no ticks.
let boughtReady = false;
export const canBuy = () => boughtReady;

// Whether the server knows my own prices and budget (029): without it the shopping list estimates from the wishes only.
let pricesReady = false;
export const canPrice = () => pricesReady;

export async function loadAll() {
  const [persons, circles, members, wishes, reservations, messages, gifts, pots, giftTr, caretakers, news, bought, myPrices, myBudget, direct] = await Promise.all([
    withTr((cols) => sb.from('persons').select(cols).order('created_at'), 'id, display_name, is_admin, created_at, photo_path', 'lang'),
    sb.from('circles').select('id, name, created_at').order('created_at'),
    sb.from('circle_members').select('circle_id, person_id'),
    sb.from('wishes').select('*').order('created_at'),
    sb.from('reservations').select('id, wish_id, reserved_by, created_at'),
    withVoice((voice) => withCircle((more) => withTr((cols) => sb.from('messages').select(cols).order('created_at', { ascending: false }).limit(1000),
      `id, list_owner_id, author_id, body, reply_to, wish_id, created_at${more}${voice}`, 'tr'))),
    sb.rpc('gift_list'),
    sb.rpc('pot_list'),
    trReady === false ? { data: [] } : sb.rpc('gift_tr_list'),
    sb.from('caretakers').select('child_id, person_id'),
    sb.from('news').select('id, author_id, body, tr, created_at, updated_at').order('created_at', { ascending: false }),
    sb.from('bought').select('reservation_id, gift_id, bought_at'),
    sb.from('my_prices').select('reservation_id, gift_id, cents'),
    sb.from('my_budget').select('recipient_id, cents'),
    sb.from('direct_messages').select('id, author_id, to_id, body, reply_to, audio_path, audio_ms, tr, created_at').order('created_at', { ascending: false }).limit(1000),
  ]);
  state.persons = must(persons);
  setPeople(state.persons);
  trReady = persons.tr;
  state.circles = must(circles);
  state.members = must(members);
  raw.wishes = sortWishes(must(wishes)); // also for places without a choice of sorting, like the chat
  state.reservations = must(reservations);
  raw.messages = must(messages).reverse();
  raw.direct = direct.error ? [] : (direct.data || []).reverse(); // without 031: no such chats
  directReady = !direct.error;
  const giftTrs = new Map((giftTr.error ? [] : giftTr.data || []).map((row) => [row.id, row.tr]));
  // without 016 on the server there are simply no ideas yet
  raw.gifts = (gifts.error ? [] : gifts.data || []).map((g) => ({ ...g, tr: giftTrs.get(g.id) ?? null }));
  state.pots = pots.error ? [] : pots.data || []; // the same for 017
  state.caretakers = caretakers.error ? [] : caretakers.data || []; // and for 025: then nobody is a child yet
  careReady = !caretakers.error;
  raw.news = news.error ? [] : news.data || []; // without 026: no news, no banner, no way to write one
  newsReady = !news.error;
  state.bought = bought.error ? [] : bought.data || []; // and for 027: a shopping list without ticks
  boughtReady = !bought.error;
  state.myPrices = myPrices.error ? [] : myPrices.data || []; // and for 029: prices only as typed on the wishes
  const budgets = myBudget.error ? [] : myBudget.data || [];
  state.myBudget = budgets.find((b) => !b.recipient_id)?.cents ?? null;
  state.personBudgets = Object.fromEntries(budgets.filter((b) => b.recipient_id).map((b) => [b.recipient_id, b.cents]));
  pricesReady = !myPrices.error && !myBudget.error;
  const me = state.persons.find((p) => p.id === state.me?.id);
  if (me) state.me = me;
  showAll();
  state.loaded = true;
  emit();
  catchUpSoon();
  readSoon();
  lookAgainForTr();
}

// A message I just sent, on the screen at once; the reload after it runs in the background (actions.sendMessage).
export function showSent(row, kind = 'messages') {
  if (!raw[kind].some((m) => m.id === row.id)) raw[kind].push(row);
  showAll();
  emit();
  scheduleReload();
}

// A message comes first and its translation a few seconds later from the writer's device (actions.js translateLater).
// No pulse tells about that translation, so a device that got a fresh message of others without one looks again once.
const FRESH_MS = 30_000;
const TR_LATER_MS = 12_000;
const fresh = (m) => Date.now() - Date.parse(m.created_at) < FRESH_MS;
const lookedAgain = new Set();
function lookAgainForTr() {
  if (!canTranslate()) return;
  const due = [...raw.messages, ...raw.direct].filter((m) => m.author_id !== state.me?.id && !m.tr && !isVoiceOnly(m) && !lookedAgain.has(m.id) && fresh(m));
  if (!due.length) return;
  due.forEach((m) => lookedAgain.add(m.id));
  setTimeout(scheduleReload, TR_LATER_MS);
}

// Who reads English gets the texts of others that came without a translation translated on this device (js/trread.js).
function readSoon() {
  if (!canTranslate() || langOf(state.me) !== 'en') return;
  const others = (rows, by) => rows.filter((row) => row[by] !== state.me.id);
  // fresh messages not yet: their writer's device is translating them right now, that would be asking twice
  const messages = others(raw.messages, 'author_id').filter((m) => !fresh(m) && !isVoiceOnly(m)); // a recording has no text
  const direct = others(raw.direct, 'author_id').filter((m) => !fresh(m) && !isVoiceOnly(m));
  const news = others(raw.news, 'author_id').filter((n) => !fresh(n)); // the same for news (026)
  readerFill({ wishes: others(raw.wishes, 'owner_id'), messages, gifts: others(raw.gifts, 'created_by'), news, direct },
    TR_FIELDS).then((added) => { if (added) { showAll(); emit(); } }, (e) => console.warn('reading translation failed', e?.message));
}

let reloadTimer;
export function scheduleReload() {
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
