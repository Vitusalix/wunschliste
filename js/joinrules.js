// Rules of the invitation link for a whole circle (supabase/migrations/013_join.sql), without any browser or server access
// so they can be tested: node js/joinrules.test.mjs

import { t } from './i18n.js';

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no look-alikes, as in private.new_code()
export const PLACES = 10; // people per link, as in join_ask()
export const PERSONAL_GROUPS = 3; // "K7QM-2XTR-9HBW"
export const LINK_GROUPS = 4; // longer, because many people get to see it

export const bare = (code) => String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const dashed = (code) => bare(code).replace(/(.{4})(?=.)/g, '$1-');

// bytes: random ones, four for each group
export function makeCode(bytes) {
  return dashed(Array.from(bytes, (byte) => LETTERS[byte % LETTERS.length]).join(''));
}

// What the server stores instead of the code, see private.hash_code().
export async function fingerprint(code, subtle = crypto.subtle) {
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(bare(code)));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// The code in "…#g=XXXX-XXXX-XXXX-XXXX", wherever it stands in the text; '' if there is none.
export function groupCodeIn(text) {
  const found = /[#&?]g=([A-Za-z0-9-]+)/.exec(String(text || ''));
  const code = found ? bare(found[1]) : '';
  return code.length === LINK_GROUPS * 4 ? code : '';
}

// The same, but also the code alone, for the field on the sign-in page.
export function typedGroupCode(text) {
  const code = bare(text);
  return groupCodeIn(text) || (code.length === LINK_GROUPS * 4 && !/[=/:]/.test(text) ? code : '');
}

// ---------- names ----------

export const tidyName = (name) => String(name || '').replace(/\s+/g, ' ').trim();

function plain(name) {
  return tidyName(name).toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/([aou])e/g, '$1').replace(/[^\p{L}\p{N} ]/gu, '');
}

// True if one letter at most is different, missing or extra.
function oneOff(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1);
}

export function sounds(a, b) {
  const [x, y] = [plain(a), plain(b)];
  if (!x || !y) return false;
  if (x === y || x.replace(/ /g, '') === y.replace(/ /g, '')) return true;
  const [p, q] = [x.split(' ')[0], y.split(' ')[0]];
  if (p === q && p.length > 1) return true; // "Nina" and "Nina Maria"
  if (Math.min(p.length, q.length) >= 3 && (p.startsWith(q) || q.startsWith(p))) return true; // "Tom" and "Thomas" are not found, "Moni" and "Monika" are
  return Math.min(p.length, q.length) >= 4 && oneOff(p, q);
}

// Rows of admin_people(), together with what the requests say: whoever was accepted counts as having a link, although
// the device has not fetched it yet.
export function withAccepted(people, requests) {
  return people.map((p) => (requests.some((request) => request.person === p.id) ? { ...p, has_link: true } : p));
}

// Somebody who is in already might be asking a second time, and would then see the reservations on their own list.
const isIn = (p) => p.devices > 0 || p.has_link;

export function lookAlikes(name, people) {
  return people.filter((p) => isIn(p) && sounds(name, p.display_name));
}

// Nobody can tell from "Mama" who that is. So the admin is asked about everybody who is in, but not about themselves.
export function alreadyIn(people, meId) {
  return people.filter((p) => isIn(p) && p.id !== meId);
}

// Who somebody new can be: prepared, in this circle, nobody signed in, no working link. Best guess first.
export function freePeople(name, people, memberIds) {
  const free = people.filter((p) => memberIds.includes(p.id) && !p.devices && !p.has_link && !p.is_admin);
  return [...free.filter((p) => sounds(name, p.display_name)), ...free.filter((p) => !sounds(name, p.display_name))];
}

// ---------- texts ----------

export function timeLeft(expiresAt, now = Date.now()) {
  const hours = (new Date(expiresAt).getTime() - now) / 3600000;
  if (hours <= 0) return t('abgelaufen');
  if (hours < 1) return t('gilt noch weniger als eine Stunde');
  if (hours < 24) return Math.floor(hours) === 1 ? t('gilt noch eine Stunde') : t('gilt noch {n} Stunden', { n: Math.floor(hours) });
  return Math.floor(hours / 24) === 1 ? t('gilt noch einen Tag') : t('gilt noch {n} Tage', { n: Math.floor(hours / 24) });
}

// The link stays at the very end, see invitetext.js.
export function groupInviteText(link) {
  return `${t('Hallo! Das ist der Link zu unserer Wunschliste. Tippe darauf und schreib deinen Namen. Danach gebe ich dich frei. Bitte gib den Link nicht weiter.')}\n\n${link}`;
}
export function letMeInText(name) {
  return t('Hallo! Ich habe mich gerade bei der Wunschliste als „{name}“ gemeldet. Gibst du mich bitte frei?', { name });
}

// What is said when the server refuses, null for everything else.
export function joinError(message) {
  const msg = String(message || '');
  if (/invalid link/.test(msg)) return t('Dieser Einladungslink gilt nicht (mehr). Frag die Person, die ihn dir geschickt hat.');
  if (/bad name/.test(msg)) return t('Bitte schreib deinen Namen, höchstens 40 Zeichen.');
  if (/already here/.test(msg)) return t('Dieses Gerät ist schon angemeldet.');
  if (/person taken/.test(msg)) return t('Diese Person ist schon angemeldet oder hat schon einen Link.');
  if (/already answered/.test(msg)) return t('Diese Anfrage ist schon beantwortet.');
  if (/unknown request/.test(msg)) return t('Diese Anfrage gibt es nicht mehr.');
  return null;
}
