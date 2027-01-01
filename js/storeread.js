// Reading the app state (js/store.js): who, which lists, chats, ideas and costs.
import { suffix } from './supa.js';
import { t } from './i18n.js';
import { state } from './store.js';
import { shoppingList, boughtKey } from './shopping.js';
import { between, threads, unreadFrom } from './direct.js';

export function person(id) {
  return state.persons.find((p) => p.id === id);
}

export function nameOf(id) {
  if (id === state.me?.id) return t('Du');
  return person(id)?.display_name || t('Jemand aus einer anderen Gruppe'); // not in any of my circles (any more)
}

// Children (025): someone without a phone whose list others look after. "Is a child" means: has caretakers.
export const caretakersOf = (childId) => state.caretakers.filter((c) => c.child_id === childId).map((c) => c.person_id);
export const isChild = (id) => state.caretakers.some((c) => c.child_id === id);
export const caresFor = (childId) => state.caretakers.some((c) => c.child_id === childId && c.person_id === state.me?.id);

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
  return others().reduce((sum, p) => sum + unreadCount(p.id), 0) + directUnread();
}

// ---------- chats between two people (031, js/direct.js) ----------
export const dmKey = (id) => `dm:${id}`; // when I last looked is kept with the other chats (markChatSeen)
export const directWith = (id) => between(state.direct, state.me?.id, id);
export const unreadDirect = (id) => unreadFrom(state.direct, state.me?.id, id, seenAt(dmKey(id)));
export const directUnread = () => threads(state.direct, state.me?.id).reduce((sum, x) => sum + unreadDirect(x.id), 0);
// Whom I can write to: a group in common and a device of their own. Children (025) would never read it, and those who
// look after them do not read along. Myself: admins, to try things out (032).
export const directPeople = () => others().filter((p) => !isChild(p.id) && sharedCircles(p.id).length);
export const canWriteTo = (id) => (id === state.me?.id ? Boolean(state.me.is_admin) : directPeople().some((p) => p.id === id));

// Somebody I share no group with any more is not among the persons; their name stays known on this device.
const NAMES_KEY = `wunschliste-dm-names${suffix}`;
const keptNames = () => { try { return JSON.parse(localStorage.getItem(NAMES_KEY)) || {}; } catch { return {}; } };
export function directName(id) {
  if (id === state.me?.id) return t('Testchat');
  return person(id)?.display_name || keptNames()[id] || t('Jemand von früher');
}
export function directThreads() {
  const list = threads(state.direct, state.me?.id);
  const names = Object.fromEntries(list.filter((x) => person(x.id)).map((x) => [x.id, person(x.id).display_name]));
  try { localStorage.setItem(NAMES_KEY, JSON.stringify({ ...keptNames(), ...names })); } catch { /* private mode */ }
  return list;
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

// My shopping list (js/shopping.js), and whether something is ticked off on it: asked before giving it back.
export const myShopping = () => shoppingList({ ...state, me: state.me?.id });
export const isBought = (row) => state.bought.some((b) => boughtKey(b) === boughtKey(row));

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
