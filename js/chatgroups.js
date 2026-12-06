// A chat per group (06's migration 023, messages.circle_id): who shares several groups with the list owner has one chat
// per group there and picks it in the chat (js/views/chat.js). With one shared group, or before 023, it is one chat as before.
import { state, sharedCircles, messagesOf, chatByCircle, seenAt } from './store.js';

const KEY = 'wunschliste-chatgroup';

function picks() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}

// The groups with a chat of their own about this person; empty when there is only one chat.
export function chatGroups(ownerId) {
  if (!chatByCircle()) return [];
  const shared = sharedCircles(ownerId);
  return shared.length > 1 ? shared : [];
}

// A message belongs to a group's chat (one without a group, from before 023, shows in all of them).
export const inGroup = (message, circleId) => !message.circle_id || message.circle_id === circleId;

// The group shown when the chat opens: the one picked last on this device, else the one written in last.
export function pickedGroup(ownerId) {
  const groups = chatGroups(ownerId);
  if (!groups.length) return null;
  const ids = groups.map((c) => c.id);
  const kept = picks()[ownerId];
  if (ids.includes(kept)) return kept;
  const last = [...messagesOf(ownerId)].reverse().find((m) => ids.includes(m.circle_id));
  return last?.circle_id || ids[0];
}

export function rememberGroup(ownerId, circleId) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...picks(), [ownerId]: circleId })); } catch { /* private mode */ }
}

// The group a new message goes to: the chosen one, or the only one shared. Nothing before 023 (the column is not there).
export function writeGroup(ownerId, chosen) {
  if (!chatByCircle()) return null;
  return chosen || sharedCircles(ownerId)[0]?.id || null;
}

// New messages of others in one group's chat, since this chat was last opened.
export function unreadIn(ownerId, circleId) {
  const seen = seenAt(ownerId);
  return messagesOf(ownerId).filter((m) => m.circle_id === circleId && m.author_id !== state.me?.id && m.created_at > seen).length;
}

// The name of the group a message was written in, where that is worth saying (several chats about this person).
export function groupOf(message) {
  if (!message?.circle_id || !chatGroups(message.list_owner_id).length) return null;
  return state.circles.find((c) => c.id === message.circle_id)?.name || null;
}
