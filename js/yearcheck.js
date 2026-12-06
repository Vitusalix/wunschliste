// "Noch aktuell?" after Christmas, without the page: when to ask and whether this person was asked already.
// Asked from 27 December to 31 January, once per season (the year that starts). Remembered on this device only
// (Vitus, 05.12.2026): on a second device the question comes once more, which is harmless.

const KEY = 'wunschliste-yearcheck';

// The season a date belongs to: '2027' from 27.12.2026 to 31.01.2027, null outside that time.
export function seasonOf(date) {
  const month = date.getMonth();
  if (month === 11 && date.getDate() >= 27) return String(date.getFullYear() + 1);
  if (month === 0) return String(date.getFullYear());
  return null;
}

function read(storage) {
  try { return JSON.parse(storage.getItem(KEY)) || {}; } catch { return {}; }
}

// Ask now? Only in the season, only with open wishes, and only if this person has not answered in this season.
export function yearCheckDue({ person, wishes, now = new Date(), storage = globalThis.localStorage }) {
  const season = seasonOf(now);
  if (!season || !person || !wishes) return false;
  return read(storage)[person] !== season;
}

// Answered ("Alles bleibt" or wishes removed): not again in this season on this device.
export function yearCheckDone({ person, now = new Date(), storage = globalThis.localStorage }) {
  const season = seasonOf(now);
  if (!season) return;
  try { storage.setItem(KEY, JSON.stringify({ ...read(storage), [person]: season })); } catch { /* private mode: asks again */ }
}
