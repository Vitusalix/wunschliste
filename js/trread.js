// Translations made on the reader's device, for texts of others that came without one (written before 018, or by
// someone who has not opened the new app yet). Kept only on this device (localStorage), never in the database: so
// nobody can put a false translation into someone else's wish, and nobody gets a sign that someone read their list.
// Only texts this device already shows go out, through the same function and the same rules as when saving
// (js/translate.js, js/trtext.js: links as numbers, personal links and codes never). Test: node js/trread.test.mjs
import { missing } from './trtext.js';

export const READ_LIMIT = 120; // texts per visit of the app, in pieces of 40 (js/trtext.js chunks)
const MAX_KEPT = 3000; // entries kept on the device

// A short fingerprint of a text: a changed text needs a new translation.
export function fingerprint(text) {
  let h = 5381;
  for (let i = 0; i < text.length; i += 1) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return `${h.toString(36)}.${text.length}`;
}

const slot = (kind, id, field) => `${kind}:${id}:${field}`;

// The row with the translations kept on this device filled in where its own tr has none for a field.
export function withKept(kind, row, fields, kept) {
  let tr = null;
  for (const field of fields) {
    const text = row?.[field];
    if (typeof text !== 'string' || !text.trim() || row.tr?.[field]) continue;
    const entry = kept[slot(kind, row.id, field)];
    if (!entry || entry.f !== fingerprint(text)) continue;
    tr = tr || { ...(row.tr || {}) };
    tr[field] = entry.tr;
  }
  return tr ? { ...row, tr } : row;
}

// What is still to be translated here: [{ key, kind, row, fields }], at most `limit` texts, none tried before in this visit.
export function due(byKind, fields, kept, tried, limit = READ_LIMIT) {
  const out = [];
  let texts = 0;
  for (const [kind, rows] of Object.entries(byKind)) {
    for (const row of rows) {
      const filled = withKept(kind, row, fields[kind], kept);
      const open = fields[kind].filter((f) => missing(filled, [f]) && !tried.has(`${slot(kind, row.id, f)}:${fingerprint(row[f])}`));
      if (!open.length) continue;
      if (texts + open.length > limit) return out;
      texts += open.length;
      out.push({ key: `${kind[0]}_${String(row.id).replace(/[^A-Za-z0-9_-]/g, '')}`, kind, row, fields: open });
    }
  }
  return out;
}

// The answers into the kept translations. Every text that was sent counts as tried, also without an answer.
export function keep(kept, items, answers, tried) {
  let added = 0;
  for (const item of items) {
    const tr = answers.get(item.key);
    for (const field of item.fields) {
      const f = fingerprint(item.row[field]);
      tried.add(`${slot(item.kind, item.row.id, field)}:${f}`);
      if (!tr?.[field]) continue;
      kept[slot(item.kind, item.row.id, field)] = { f, tr: tr[field] };
      added += 1;
    }
  }
  return added;
}

// Only what still belongs to a row this device has, and not more than MAX_KEPT entries.
export function prune(kept, byKind) {
  const alive = new Set(Object.entries(byKind).flatMap(([kind, rows]) => rows.map((row) => `${kind}:${row.id}:`)));
  const entries = Object.entries(kept).filter(([key]) => alive.has(key.slice(0, key.lastIndexOf(':') + 1)));
  return Object.fromEntries(entries.slice(-MAX_KEPT));
}
