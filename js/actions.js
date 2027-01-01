// Changing things: every write goes to the server, then the state is loaded again (js/store.js).
import { sb } from './supa.js';
import { refusePersonal } from './ownlink.js';
import { orJoin } from './orgroup.js';
import { removeImages } from './images.js';
import { audioPath, clampMs, isVoiceOnly, VOICE_BODY } from './voice.js';
import { catchUp, translateFields, translateRows } from './translate.js';
import { state, must, loadAll, raw, TR_FIELDS, canTranslate, scheduleReload, showAll, emit, originals, showSent } from './store.js';

const AUDIO_BUCKET = 'chat-audio';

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
const triedKey = (kind, row) => `${kind}:${row.id}:${TR_FIELDS[kind].map((n) => row[n] ?? '').join('|')}`;
let catchUpAt = 0;
export function catchUpSoon() {
  if (!canTranslate() || !state.me || Date.now() - catchUpAt < 10 * 60_000) return;
  catchUpAt = Date.now();
  setTimeout(() => catchUpMine().catch((e) => console.warn('catch-up failed', e?.message)), 3000);
}
async function catchUpMine() {
  const me = state.me.id;
  const fresh = (kind) => (row) => {
    const key = triedKey(kind, row);
    if (tried.has(key)) return false;
    tried.add(key);
    return true;
  };
  const merged = (row, tr) => ({ ...(row.tr || {}), ...tr });
  let saved = 0;
  saved += await catchUp(raw.wishes.filter((w) => w.owner_id === me && !w.deleted_at).filter(fresh('wishes')), TR_FIELDS.wishes,
    async (row, tr) => must(await sb.from('wishes').update({ tr: merged(row, tr) }).eq('id', row.id)));
  saved += await catchUp(raw.messages.filter((m) => m.author_id === me && !m.tr && !isVoiceOnly(m)).filter(fresh('messages')), TR_FIELDS.messages,
    async (row, tr) => must(await SET_TR.messages(row.id, tr)));
  saved += await catchUp(raw.direct.filter((m) => m.author_id === me && !m.tr && !isVoiceOnly(m)).filter(fresh('direct')), TR_FIELDS.direct,
    async (row, tr) => must(await SET_TR.direct(row.id, tr)));
  saved += await catchUp(raw.news.filter((n) => n.author_id === me && !n.tr).filter(fresh('news')), TR_FIELDS.news,
    async (row, tr) => must(await SET_TR.news(row.id, tr)));
  saved += await catchUp(raw.gifts.filter((g) => g.created_by === me).filter(fresh('gifts')), TR_FIELDS.gifts,
    async (row, tr) => must(await sb.rpc('gift_set_tr', { gift: row.id, tr: merged(row, tr) })));
  if (saved) scheduleReload();
}

// A message (or a note to everyone, 026) is there at once; its translation follows (message_set_tr and news_set_tr only
// fill an empty tr). If that fails, the text stays as it is and catchUpMine tries again on a later visit.
// Other devices look again for a message (store.js); news_set_tr pulses everyone.
const SET_TR = {
  messages: (id, tr) => sb.rpc('message_set_tr', { message: id, tr }),
  news: (id, tr) => sb.rpc('news_set_tr', { news: id, tr }),
  direct: (id, tr) => sb.rpc('dm_set_tr', { message: id, tr }),
};
function translateLater(row, kind = 'messages') {
  if (!canTranslate()) return;
  const key = triedKey(kind, row);
  tried.add(key);
  trOf({ body: row.body })
    .then(async (tr) => { if (tr) must(await SET_TR[kind](row.id, tr)); else tried.delete(key); })
    .catch((e) => { tried.delete(key); console.warn('translation not saved', e?.message); });
}

export const actions = {
  // owner: my own list, or the list of a child I look after (025; the database checks that)
  addWish: async (fields, owner = state.me.id) => {
    checkWish(fields);
    const tr = await trOf(texts(fields, TR_FIELDS.wishes));
    must(await sb.from('wishes').insert({ ...fields, ...(tr ? { tr } : {}), owner_id: owner }));
    await reloadAfterAdding();
  },
  addWishes: async (rows, owner = state.me.id) => {
    rows.forEach(checkWish);
    const trs = canTranslate()
      ? await translateRows(rows.map((row, i) => ({ key: `w${i}`, fields: texts(row, TR_FIELDS.wishes) })), 20_000) : new Map();
    const created = must(await sb.from('wishes')
      .insert(rows.map((row, i) => ({ ...row, ...(trs.get(`w${i}`) ? { tr: trs.get(`w${i}`) } : {}), owner_id: owner })))
      .select('id, title, url, price'));
    await reloadAfterAdding();
    return created;
  },
  updateWish: async (id, fields) => {
    checkWish(fields);
    const tr = await changedTr(raw.wishes.find((w) => w.id === id), fields, TR_FIELDS.wishes);
    await act(sb.from('wishes').update(tr ? { ...fields, tr } : fields).eq('id', id));
  },
  // The own list (or a child's, 025) in this order; ids that are not on it or not there any more are ignored.
  reorderWishes: (ids, child = null) => act(sb.rpc('reorder_wishes', child ? { ids, child } : { ids })),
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
  joinOr: async (ids, owner = state.me.id) => {
    const mine = state.wishes.filter((w) => w.owner_id === owner);
    const { group, ids: all } = orJoin(mine, ids, crypto.randomUUID());
    await act(sb.from('wishes').update({ or_group: group }).in('id', all));
    return group;
  },
  leaveOr: (id) => act(sb.from('wishes').update({ or_group: null }).eq('id', id)),
  reserve: (wishId) => act(sb.from('reservations').insert({ wish_id: wishId, reserved_by: state.me.id })),
  release: (reservationId) => act(sb.from('reservations').delete().eq('id', reservationId)),
  // Several presents at once ("Alles verschenkt?"), one after the other and one reload: wishes I reserved and ideas I got
  // (items of js/shopping.js). Resolves with how many did not work.
  setGivenAll: async (items, gifted) => {
    let failed = 0;
    for (const item of items) {
      const { error } = await (item.kind === 'gift' ? sb.rpc('gift_gifted', { gift: item.id, gifted }) : sb.rpc('set_gifted', { wish: item.id, gifted }));
      if (error) failed += 1;
    }
    await loadAll();
    return failed;
  },
  setGifted: (wishId, gifted) => act(sb.rpc('set_gifted', { wish: wishId, gifted })),
  // extra: { reply_to, wish_id, circle_id } (all optional). Resolves with the new message id as soon as it is saved:
  // no waiting for the translation or for loading everything again.
  sendMessage: async (listOwnerId, body, extra = {}) => {
    refusePersonal(body);
    const row = must(await sb.from('messages')
      .insert({ list_owner_id: listOwnerId, author_id: state.me.id, body, ...extra })
      .select('*').single());
    showSent(row);
    translateLater(row);
    return row.id;
  },
  // A voice message (030): first the recording into my own folder of this chat, then the message pointing at it. If the
  // message cannot be saved, the file goes again (whatever is left over, the server clears away daily).
  sendVoice: async (listOwnerId, { blob, ms, type }, extra = {}) => {
    const path = audioPath({ circle: extra.circle_id, owner: listOwnerId, me: state.me.id, type, name: crypto.randomUUID() });
    must(await sb.storage.from(AUDIO_BUCKET).upload(path, blob, { contentType: type }));
    const res = await sb.from('messages').insert({ list_owner_id: listOwnerId, author_id: state.me.id, body: VOICE_BODY,
      audio_path: path, audio_ms: clampMs(ms), ...extra }).select('*').single();
    if (res.error) sb.storage.from(AUDIO_BUCKET).remove([path]).catch(() => {});
    const row = must(res);
    showSent(row); // no translation: there is no text
    return row.id;
  },
  deleteMessage: async (id) => {
    const path = raw.messages.find((m) => m.id === id && m.author_id === state.me.id)?.audio_path;
    await act(sb.from('messages').delete().eq('id', id));
    if (path) sb.storage.from(AUDIO_BUCKET).remove([path]).catch(() => {}); // if not, the server clears it away
  },
  // A chat between two people (031): the same three steps in a table of its own. No id or time from here.
  sendDirect: async (to, body, extra = {}) => {
    refusePersonal(body);
    const row = must(await sb.from('direct_messages').insert({ author_id: state.me.id, to_id: to, body, ...extra }).select('*').single());
    showSent(row, 'direct');
    translateLater(row, 'direct');
    return row.id;
  },
  sendDirectVoice: async (to, { blob, ms, type }, extra = {}) => {
    const path = audioPath({ circle: 'dm', owner: to, me: state.me.id, type, name: crypto.randomUUID() });
    must(await sb.storage.from(AUDIO_BUCKET).upload(path, blob, { contentType: type }));
    const res = await sb.from('direct_messages').insert({ author_id: state.me.id, to_id: to, body: VOICE_BODY,
      audio_path: path, audio_ms: clampMs(ms), ...extra }).select('*').single();
    if (res.error) sb.storage.from(AUDIO_BUCKET).remove([path]).catch(() => {});
    const row = must(res);
    showSent(row, 'direct');
    return row.id;
  },
  deleteDirect: async (id) => {
    const path = raw.direct.find((m) => m.id === id && m.author_id === state.me.id)?.audio_path;
    await act(sb.from('direct_messages').delete().eq('id', id));
    if (path) sb.storage.from(AUDIO_BUCKET).remove([path]).catch(() => {});
  },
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
  // Shopping list (027): a reserved wish or an idea I took on, ticked off as bought or not. Only I see the tick.
  setBought: (item, bought) => act(sb.rpc('set_bought', item.kind === 'wish'
    ? { reservation: item.reservation, bought } : { gift: item.id, bought })),
  // Shopping list (029): what a present really costs me (null: the price on the wish again), and my budget. Only I see them.
  setMyPrice: (item, cents) => act(sb.rpc('set_my_price', item.kind === 'wish'
    ? { reservation: item.reservation, cents } : { gift: item.id, cents })),
  setMyBudget: (cents, recipient = null) => act(sb.rpc('set_my_budget', recipient ? { cents, recipient } : { cents })),
  // Admin (026): a note to everyone, new (id null) or changed. Resolves with its id; the translation follows.
  saveNews: async (body, id = null) => {
    refusePersonal(body);
    const saved = must(await sb.rpc('admin_news_save', id ? { body, news: id } : { body }));
    await loadAll();
    const row = raw.news.find((n) => n.id === saved);
    if (row && !row.tr) translateLater(row, 'news');
    return saved;
  },
  deleteNews: (id) => act(sb.rpc('admin_news_delete', { news: id })),
  // Admin (025): someone looks after the list of a person without a phone, or no longer.
  setCaretaker: (child, person, cares) => act(sb.rpc('admin_set_caretaker', { child, person, cares })),
  // The language I read what others write in (018), for me on every device.
  setLang: (lang) => act(sb.rpc('set_my_lang', { lang })),
  // "Original" under a translated text, and back. Only on this screen, nothing is saved.
  showOriginal: (kind, id, on) => {
    originals[on ? 'add' : 'delete'](`${kind}:${id}`);
    showAll();
    emit();
  },
};
