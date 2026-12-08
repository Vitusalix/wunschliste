// Reading the app state (js/store.js): who, which lists, chats, ideas and costs.
import { suffix } from './supa.js';
import { t } from './i18n.js';
import { state } from './store.js';
import { shoppingList, boughtKey } from './shopping.js';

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
