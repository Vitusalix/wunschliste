// Asks the edge function translate for the texts a person is saving. Never throws and never holds saving up for long:
// what does not come back in time is saved without a translation and caught up on later (catchUp).
// Only the person's own texts go out, links as numbers, personal links and codes not at all (js/trtext.js).
// readerFill: texts of others without a translation, translated for this device only (js/trread.js).
import { sb, suffix } from './supa.js';
import { chunks, missing, prepareRow, rowTr } from './trtext.js';
import { due, keep, prune, withKept } from './trread.js';

const WAIT_MS = 8000; // saving waits at most this long
const CATCH_UP_WAIT_MS = 40_000;

async function ask(texts, wait) {
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve(null), wait); });
  const send = sb.functions.invoke('translate', { body: { texts } })
    .then(({ data, error }) => (error || !data?.texts ? null : data.texts))
    .catch(() => null);
  try {
    return await Promise.race([send, late]);
  } finally {
    clearTimeout(timer);
  }
}

// One row before it is saved: fields { title, note } -> tr, or null if nothing came back (then it is saved without).
export async function translateFields(fields) {
  const prepared = prepareRow('r', fields);
  if (!prepared.texts.length) return rowTr('r', fields, prepared, {});
  const answers = await ask(prepared.texts, WAIT_MS);
  return answers ? rowTr('r', fields, prepared, answers) : null;
}

// Several rows at once (an imported list): [{ key, fields }] -> Map key -> tr (null where nothing came back).
export async function translateRows(rows, wait = CATCH_UP_WAIT_MS) {
  const prepared = new Map(rows.map((row) => [row.key, prepareRow(row.key, row.fields)]));
  const answers = {};
  for (const piece of chunks([...prepared.values()].flatMap((p) => p.texts))) {
    Object.assign(answers, (await ask(piece, wait)) || {});
  }
  return new Map(rows.map((row) => [row.key, rowTr(row.key, row.fields, prepared.get(row.key), answers)]));
}

// Texts this person wrote earlier (or that were saved without a translation): translate them now and hand each tr to
// save(row, tr). Only rows the caller passes in, which must be the person's own. At most `max` rows per call.
export async function catchUp(rows, fields, save, max = 40) {
  const due = rows.filter((row) => missing(row, fields)).slice(0, max);
  if (!due.length) return 0;
  const done = await translateRows(due.map((row) => ({ key: String(row.id).replace(/[^A-Za-z0-9_-]/g, ''), fields: pick(row, fields), row })));
  let saved = 0;
  for (const row of due) {
    const tr = done.get(String(row.id).replace(/[^A-Za-z0-9_-]/g, ''));
    if (!tr) continue;
    try {
      await save(row, tr);
      saved += 1;
    } catch (error) {
      console.warn('translation not saved', error?.message);
    }
  }
  return saved;
}

const pick = (row, fields) => Object.fromEntries(fields.map((field) => [field, row[field] ?? '']));

// ---------- on the reader's device (js/trread.js) ----------
const KEPT_KEY = `wunschliste-tr${suffix}`;
let kept = null;
const tried = new Set(); // texts sent in this visit, with or without an answer: not again
let reading = false;
function keptHere() {
  if (!kept) {
    try { kept = JSON.parse(localStorage.getItem(KEPT_KEY)) || {}; } catch { kept = {}; }
  }
  return kept;
}

// The row with what this device translated before, for texts its writer left without a translation.
export const withKeptHere = (kind, row, fields) => withKept(kind, row, fields, keptHere());

// byKind: { wishes: [...], messages: [...], gifts: [...] } of others, all of them rows this device shows.
// Resolves with how many texts got a translation (then the screen should be drawn again).
export async function readerFill(byKind, fields) {
  if (reading) return 0;
  const items = due(byKind, fields, keptHere(), tried);
  if (!items.length) return 0;
  reading = true;
  try {
    const answers = await translateRows(items.map((item) => ({ key: item.key,
      fields: Object.fromEntries(item.fields.map((field) => [field, item.row[field]])) })));
    const added = keep(keptHere(), items, answers, tried);
    kept = prune(kept, byKind);
    try { localStorage.setItem(KEPT_KEY, JSON.stringify(kept)); } catch { /* storage full: kept for this visit only */ }
    return added;
  } finally {
    reading = false;
  }
}
