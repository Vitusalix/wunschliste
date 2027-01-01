// Chats between two people (031, public.direct_messages: author_id, to_id). Pure, tested in js/direct.test.mjs; with the
// app state: js/storeread.js, the pages: js/views/direct.js.

// The other person of a message. A message to myself (admins trying things out, 032) is a chat with me.
export const partnerOf = (message, me) => (message.author_id === me ? message.to_id : message.author_id);

export const between = (rows, me, other) => rows.filter((m) => partnerOf(m, me) === other);

// rows: oldest first -> [{ id: the other person, last }], the newest conversation first
export function threads(rows, me) {
  const last = new Map();
  for (const row of rows) last.set(partnerOf(row, me), row);
  return [...last].map(([id, row]) => ({ id, last: row })).sort((a, b) => b.last.created_at.localeCompare(a.last.created_at));
}

// What the other one wrote since I last looked. seen(id) -> time
export const unreadFrom = (rows, me, other, seen) => between(rows, me, other)
  .filter((m) => m.author_id !== me && m.created_at > seen).length;
