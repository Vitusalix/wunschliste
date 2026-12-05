// The invitation link for a whole circle: what is asked of the server and kept on this device.
// Codes are made here; the server only gets their fingerprints. A code is stored before it is sent, so a lost answer
// is repaired by simply asking again with the same one.
import { sb, ensureSession, suffix } from './supa.js';
import { bare, dashed, makeCode, fingerprint, tidyName, LINK_GROUPS, PERSONAL_GROUPS } from './joinrules.js';

// Every code lies under a name that starts with "wunschliste-code": js/ownlink.js looks there for what must not get out.
const MINE = `wunschliste-code${suffix}`; // the personal code, as in supa.js
const NEXT = `wunschliste-code.next${suffix}`; // the personal code that is being handed in
const ASKED = `wunschliste-code.asked${suffix}`; // the link this device has asked with
const NAME = `wunschliste-join-name${suffix}`;
const CAME = `wunschliste-join-came${suffix}`;
const linkKey = (circle, next = '') => `wunschliste-code.group${next}.${circle}${suffix}`;

const memory = new Map(); // where storage is not allowed, everything works until the page is closed
function get(key) {
  try { return localStorage.getItem(key) ?? memory.get(key) ?? null; } catch { return memory.get(key) ?? null; }
}
function set(key, value) {
  memory.set(key, value);
  try { localStorage.setItem(key, value); } catch { /* memory has it */ }
}
function drop(key) {
  memory.delete(key);
  try { localStorage.removeItem(key); } catch { /* nothing there */ }
}
const fresh = (groups) => bare(makeCode(crypto.getRandomValues(new Uint8Array(groups * 4))));

async function call(name, args) {
  const { data, error } = await sb.rpc(name, args);
  if (error) throw error;
  return data;
}

// ---------- the new person ----------

export const askedName = () => get(NAME) || '';
export const askedCode = () => get(ASKED) || '';
export const cameByGroupLink = () => get(CAME) === '1';

// none, waiting, accepted, declined or here. A server without invitation links knows of none.
export async function joinStatus() {
  const { data } = await sb.auth.getSession();
  if (!data.session) return 'none';
  const { data: status, error } = await sb.rpc('join_status');
  if (error?.code === 'PGRST202') return 'none';
  if (error) throw error;
  return ['waiting', 'accepted', 'declined', 'here'].includes(status) ? status : 'none'; // anything else: the normal sign-in page
}

export async function ask(code, name) {
  await ensureSession();
  const status = await call('join_ask', { code: bare(code), name: tidyName(name) });
  set(ASKED, bare(code));
  if (status === 'waiting') set(NAME, tidyName(name));
  return status;
}

export const takeBack = () => call('join_cancel');

// False: somebody else has become this person by now.
export async function finish() {
  const code = get(NEXT) || fresh(PERSONAL_GROUPS);
  set(NEXT, code);
  const ok = await call('join_finish', { hash: await fingerprint(code) });
  if (ok) {
    set(MINE, code);
    set(CAME, '1');
  }
  for (const key of [NEXT, NAME, ASKED]) drop(key);
  return ok;
}

// The answer to finish() got lost: the device is in, but its code is not kept as its own yet. True if it is now.
export async function settle() {
  if (!get(NEXT)) return false;
  try {
    return await finish();
  } catch (error) {
    if (/already here/.test(error?.message)) for (const key of [NEXT, NAME, ASKED]) drop(key); // came in some other way
    else console.warn('join not settled', error);
    return false;
  }
}

// ---------- the admins of a circle ----------

export const joins = { links: [], requests: [], there: false };
export const waiting = () => joins.requests.filter((request) => !request.person);

// True if something is different from before.
export async function loadJoins() {
  const { data, error } = await sb.rpc('admin_join_list');
  if (error?.code === 'PGRST202') return false; // a server without invitation links
  if (error) throw error;
  const before = JSON.stringify(joins);
  Object.assign(joins, data, { there: true });
  return JSON.stringify(joins) !== before;
}

// The link as this device remembers it, or null.
export function rememberedLink(circle) {
  const code = get(linkKey(circle));
  return code ? groupLink(code) : null;
}
function groupLink(code) {
  return `${location.href.split('#')[0].split('?')[0]}#g=${dashed(code)}`;
}

export async function openLink(circle) {
  const code = get(linkKey(circle, '.next')) || fresh(LINK_GROUPS);
  set(linkKey(circle, '.next'), code);
  try {
    await call('admin_join_open', { circle, hash: await fingerprint(code) });
  } catch (error) {
    if (error?.code === '23505') drop(linkKey(circle, '.next')); // switched off in the meantime: the next try takes a new one
    throw error;
  }
  set(linkKey(circle), code);
  drop(linkKey(circle, '.next'));
  return groupLink(code);
}

export async function closeLink(circle) {
  await call('admin_join_close', { circle });
  drop(linkKey(circle));
}

export const accept = (request, person) => call('admin_join_accept', { request, person });
export const decline = (request) => call('admin_join_decline', { request });
