// Asks the edge function translate for the texts a person is saving. Never throws and never holds saving up for long:
// what does not come back in time is saved without a translation and caught up on later (catchUp).
// Only the person's own texts go out, links as numbers, personal links and codes not at all (js/trtext.js).
import { sb } from './supa.js';
import { chunks, missing, prepareRow, rowTr } from './trtext.js';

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
