// "Alles verschenkt?" after Christmas (Vitus 01.01.2027), without the page: when to ask, about what, and what starts
// ticked. In the same weeks as "Noch aktuell?" (js/yearcheck.js). Remembered on this device only: a second device asks again.
// Test: node js/givencheck.test.mjs
import { seasonOf } from './yearcheck.js';

const KEY = 'wunschliste-verschenkt';
const DAY = 86400000;

// What I got for others and took on before Christmas was over. What somebody deleted has its own card on the list.
export function givenItems(groups, now = new Date()) {
  const season = seasonOf(now);
  if (!season) return [];
  const end = new Date(Number(season) - 1, 11, 26).getTime(); // 26.12., 0:00 on this device
  return groups.flatMap((group) => group.items).filter((item) => !item.gone && !(item.at && new Date(item.at).getTime() >= end));
}

// Whoever ticks off "gekauft" has not given away what is not bought. Without any tick everything counts as given.
export function startsTicked(items) {
  const uses = items.some((item) => item.bought);
  return items.map((item) => !uses || item.bought);
}

function read(storage) {
  try { return JSON.parse(storage.getItem(KEY)) || {}; } catch { return {}; }
}
export function givenDue({ person, items, now = new Date(), storage = globalThis.localStorage }) {
  if (!person || !items.length || !seasonOf(now)) return false;
  return !(read(storage)[person] > now.getTime());
}
// "Später", or something is still to be handed over: quiet for some days.
export function givenLater({ person, days, now = new Date(), storage = globalThis.localStorage }) {
  try { storage.setItem(KEY, JSON.stringify({ ...read(storage), [person]: now.getTime() + days * DAY })); } catch { /* private mode */ }
}
