// Personal links and codes are for signing in. Wherever others could read it (wishes, chat) or it would leave the
// device (shop lookup), they are turned away. Imports only the language helper, so that every part of the app can use it.
// No look-behind: older iPhones cannot read it. Test: node js/ownlink.test.mjs

import { mark } from './i18n.js';

// Both stay German here (the key); whoever shows them writes t(OWN_LINK) / t(OWN_LINK_FIX).
export const OWN_LINK = mark('Das ist ein persönlicher Link oder Code zum Anmelden. Damit ihn niemand sonst sieht, wird er hier nicht gespeichert.');
export const OWN_LINK_FIX = mark('Das ist ein persönlicher Link oder Code zum Anmelden. Damit ihn niemand sonst sieht, wird er hier nicht gespeichert. Bitte nimm ihn heraus.');

// The codes come from private.new_code(): 32 letters and digits without look-alikes, "K7QM-2XTR-9HBW".
const SIGN = '[A-HJ-NP-Za-hj-np-z2-9]';
const GROUPS = `${SIGN}{4}-?${SIGN}{4}-?${SIGN}{4}`;
const END = '(?![A-Za-z0-9])';
// "#k=" with three groups of four is ours whatever the address; "?k=" and "&k=" are common in shops, so those only
// count behind the address of this app.
const IN_FRAGMENT = new RegExp(`#(?:[^\\s#]*&)?k=${SIGN}{4}-${SIGN}{4}-${SIGN}{4}${END}`);
const IN_OURS = new RegExp(`[#?&](?:k=${GROUPS}|g=${GROUPS}-?${SIGN}{4})${END}`);
// The invitation link of a whole circle, "#g=" with four groups (js/joinrules.js). Four groups alone are not refused:
// vouchers look like that. The codes this device knows are refused in any spelling anyway.
const GROUP_LINK = new RegExp(`#(?:[^\\s#]*&)?g=${SIGN}{4}-${SIGN}{4}-${SIGN}{4}-${SIGN}{4}${END}`);
// A code on its own: capitals, not part of a longer number. Without a digit it could be three words.
const ALONE = /(?:^|[^A-Za-z0-9-])([A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4})(?![A-Za-z0-9-])/g;
const URLS = /(?:https?:\/\/|www\.)\S+/gi;
const PUBLIC = 'vitusalix.github.io/wunschliste';

const bare = (text) => text.toUpperCase().replace(/[^A-Z0-9]/g, '');

// Links inside other links are percent-encoded, sometimes twice.
function readings(text) {
  const all = [text.replace(/[​-‏⁠﻿­]/g, '')];
  for (let i = 0; i < 2; i += 1) {
    const last = all[all.length - 1];
    const next = last.replace(/%(23|26|2[dD]|2[fF]|3[aAdDfF])/g, (_, hex) => String.fromCharCode(parseInt(hex, 16))).replace(/%25/g, '%');
    if (next === last) break;
    all.push(next);
  }
  return all;
}

// bases: addresses of this app without the protocol; codes: the codes known on this device.
export function isPersonal(value, { bases = [PUBLIC], codes = [] } = {}) {
  if (typeof value !== 'string' || value.length < 12) return false;
  return readings(value).some((text) => {
    const letters = bare(text);
    if (codes.some((code) => bare(code).length >= 12 && letters.includes(bare(code)))) return true;
    if (IN_FRAGMENT.test(text) || GROUP_LINK.test(text)) return true;
    const ours = bases.some((base) => base && text.split(base).slice(1).some((rest) => IN_OURS.test(rest.split(/\s/)[0])));
    if (ours) return true;
    const words = text.replace(URLS, ' ');
    ALONE.lastIndex = 0;
    for (let found = ALONE.exec(words); found; found = ALONE.exec(words)) {
      if (/\d/.test(found[1]) && /[A-Z]/.test(found[1])) return true;
    }
    return false;
  });
}

function here() {
  const bases = [PUBLIC];
  const codes = [];
  try {
    bases.push(`${location.host}${location.pathname.replace(/index\.html$/, '').replace(/\/$/, '')}`);
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key.startsWith('wunschliste-code')) codes.push(localStorage.getItem(key)); // also of other people on this device
    }
  } catch { /* no storage: the known codes are missing, everything else still works */ }
  return { bases, codes };
}

// True if any of these texts holds a personal link or code.
export function personal(...values) {
  const where = here();
  return values.some((value) => isPersonal(value, where));
}

// The last barrier, right before something is saved or sent.
export function refusePersonal(...values) {
  if (personal(...values)) throw new Error('personal link');
}
