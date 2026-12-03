// Drafts of new wishes, kept on this device only: one entry per person and draft, written on every input, so the
// back gesture, a crash or a closed app lose nothing. Own photos are not kept, only how many there were.
import { personal } from './ownlink.js';

const PREFIX = 'wunschliste-draft:';
const keyOf = (owner, id) => `${PREFIX}${owner}:${id}`;
const text = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '');

// Whatever an older version or another program left there: only known fields, in the expected form.
function tidy(raw, id) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const draft = {
    id,
    title: text(raw.title, 2000),
    url: text(raw.url, 4000),
    price: text(raw.price, 200),
    currency: raw.currency === 'USD' ? 'USD' : 'EUR',
    note: text(raw.note, 5000),
    favorite: raw.favorite === true,
    orWith: text(raw.orWith, 64) || null, // "+ Oder …": the wish this one is an alternative to (js/orview.js)
    autoTitle: text(raw.autoTitle, 2000), // name that came from the shop, may be replaced by another link
    looked: raw.looked === true, // the shop has already been asked about this link
    shopImage: text(raw.shopImage, 4000) || null, // fetched again when the draft is opened
    photos: Number.isInteger(raw.photos) && raw.photos > 0 ? raw.photos : 0,
    attempt: raw.attempt && Array.isArray(raw.attempt.known) ? raw.attempt : null,
    updated: text(raw.updated, 40),
  };
  return isEmpty(draft) ? null : draft;
}

export function isEmpty(draft) {
  return ![draft.title, draft.url, draft.price, draft.note].some((value) => value && value.trim());
}

// What counts as "the same input", e.g. to notice that nothing was changed.
export function contentOf(draft) {
  return JSON.stringify([draft.title, draft.url, draft.price, draft.currency, draft.note, draft.favorite, draft.photos]);
}

// Newest first. Broken entries are skipped, not deleted.
export function loadDrafts(owner) {
  const drafts = [];
  try {
    const prefix = keyOf(owner, '');
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!owner || !key.startsWith(prefix)) continue;
      try {
        const draft = tidy(JSON.parse(localStorage.getItem(key)), key.slice(prefix.length));
        if (draft) drafts.push(draft);
      } catch { /* not readable, skip it */ }
    }
  } catch { /* no storage on this device */ }
  return drafts.sort((a, b) => b.updated.localeCompare(a.updated));
}

// false when the device did not keep it (private mode, storage full): then the app has to ask as if there were no drafts.
export function saveDraft(owner, draft) {
  if (!owner || isEmpty(draft) || personal(draft.title, draft.url, draft.price, draft.note)) return false;
  try {
    const value = JSON.stringify({ ...draft, updated: new Date().toISOString() });
    localStorage.setItem(keyOf(owner, draft.id), value);
    return localStorage.getItem(keyOf(owner, draft.id)) === value;
  } catch {
    return false;
  }
}

export function removeDraft(owner, id) {
  try { localStorage.removeItem(keyOf(owner, id)); } catch { /* nothing there to remove */ }
}

// ---------- never add the same wish twice ----------
// A wish can arrive although the answer gets lost on the way. Remember what was sent and which wishes existed before.

const own = (wishes, owner) => wishes.filter((w) => w.owner_id === owner && !w.deleted_at && !w.gifted_at);

export function makeAttempt(fields, wishes, owner, draft) {
  const { title, url = null, price = null, note = null } = fields;
  return { title, url, price, note, known: own(wishes, owner).map((w) => w.id), content: contentOf(draft) };
}

// The wish an earlier attempt has already created, if any.
export function findSaved(attempt, wishes, owner) {
  if (!attempt) return null;
  return own(wishes, owner).find((w) => !attempt.known.includes(w.id) && w.title === attempt.title
    && (w.url ?? null) === (attempt.url ?? null) && (w.price ?? null) === (attempt.price ?? null)
    && (w.note ?? null) === (attempt.note ?? null)) || null;
}

// Drafts to show: those that turned out to be saved after all (and were not changed since) are cleared away.
export function openDrafts(owner, wishes) {
  return loadDrafts(owner).filter((draft) => {
    const done = draft.attempt?.content === contentOf(draft) && findSaved(draft.attempt, wishes, owner);
    if (done) removeDraft(owner, draft.id);
    return !done;
  });
}
