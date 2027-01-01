// "Die ersten Schritte" for somebody new (Vitus 01.01.2027), without the page: for whom, and which steps.
// Remembered on this device, per person: 'on' while the card is up, 'done' once everything is ticked or it was closed.
// Who has wishes when the app first asks is no beginner: 'done' at once, so emptying the list later does not bring it up.
// Test: node js/firststeps.test.mjs
const KEY = 'wunschliste-start';
const NEW_DAYS = 90; // an invitation may lie around for a while before it is used

function read(storage) {
  try { return JSON.parse(storage.getItem(KEY)) || {}; } catch { return {}; }
}
export function remember({ person, value, storage = globalThis.localStorage }) {
  try { storage.setItem(KEY, JSON.stringify({ ...read(storage), [person]: value })); } catch { /* private mode: asked again */ }
}

export function isNew({ person, since, wishes, now = new Date(), storage = globalThis.localStorage }) {
  const known = read(storage)[person];
  if (known) return known === 'on';
  const age = (now - new Date(since)) / 86400000;
  const fresh = !wishes && age < NEW_DAYS; // no date: not new
  remember({ person, value: fresh ? 'on' : 'done', storage });
  return fresh;
}

// push: 'on' | 'off' | 'denied' | 'install-first' | 'unsupported' (js/push.js). What does not work here is no step.
// On an iPhone notices only work from the home screen, so that step comes first there.
export function steps({ wishes, push, installed, canInstall }) {
  const app = installed || canInstall ? [{ key: 'app', done: installed }] : [];
  const bell = ['on', 'off', 'install-first'].includes(push) ? [{ key: 'push', done: push === 'on' }] : [];
  return [{ key: 'wish', done: wishes > 0 }, ...(push === 'install-first' ? [...app, ...bell] : [...bell, ...app])];
}
