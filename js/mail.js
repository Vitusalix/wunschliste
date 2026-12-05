// Own mail address, events and the invitation mail: the calls to the database and to the edge function `mail`.
import { t, mark } from './i18n.js';
import { sb } from './supa.js';
import { state } from './store.js';
import { langOf } from './trtext.js';

const TEXTS = { // German, marked here and translated where the error is built
  'bad address': mark('Das sieht nicht nach einer Mail-Adresse aus.'),
  'too many': mark('Für heute sind es schon genug Mails. Morgen geht es wieder.'),
  'mail not set up': mark('Der Mailversand ist noch nicht eingerichtet.'),
  'not sent': mark('Die Mail ging nicht raus. Stimmt die Adresse?'),
  'invalid link': mark('Der Einladungslink gilt nicht mehr. Erstelle einen neuen.'),
  'admin only': mark('Das darf nur die Verwaltung.'),
  'unknown person': mark('Diese Person ist nicht in der Gruppe.'),
  'unknown circle': mark('Diese Gruppe verwaltest du nicht.'),
  'unknown event': mark('Dieses Ereignis gibt es nicht mehr.'),
};

export class MailError extends Error {
  friendly = true;
}

function fail(reason) {
  throw new MailError(t(TEXTS[reason] || mark('Das hat nicht geklappt. Bitte nochmal versuchen.')));
}

async function rpc(name, args) {
  const { data, error } = await sb.rpc(name, args);
  if (error) fail(Object.keys(TEXTS).find((k) => error.message?.includes(k)) || 'failed');
  return data;
}

async function invoke(body) {
  const { data, error } = await sb.functions.invoke('mail', { body });
  if (!error) return data;
  let reason = 'failed';
  try {
    reason = (await error.context.json()).error || reason;
  } catch {
    if (/fetch|network/i.test(String(error.message))) throw error; // the usual "Keine Verbindung" toast
  }
  return fail(reason);
}

// ---------- own address ----------
export const mailMine = () => rpc('mail_mine'); // { address, pending } or null
export const requestCode = (address) => invoke({ action: 'code', address, lang: langOf(state.me) }); // in the own language
export const confirmCode = (code) => rpc('mail_confirm', { code });
export const deleteMail = (onlyPending = false) => rpc('mail_delete', { only_pending: onlyPending });

// ---------- invitation ----------
// "a@x.de, b@y.de" or one per line into a clean list; the ones that are no address come back separately.
export function splitAddresses(text) {
  const parts = String(text || '').split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
  const good = [...new Set(parts.filter((s) => /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(s) && s.length <= 254))];
  return { good, bad: parts.filter((s) => !good.includes(s)) };
}
// lang: 'de' or 'en', picked in the form (the invited people have no language of their own yet)
export const sendInvites = (code, addresses, lang) => invoke({ action: 'invite', code, addresses, lang });

// ---------- events ----------
export async function loadEvents() {
  const { data, error } = await sb.from('events').select('id, circle_id, title, day, month, year, person_id, announced_at');
  if (error) throw error;
  return data;
}
export const saveEvent = (e) => rpc('admin_event_save', {
  event: e.id ?? null, circle: e.circle_id, title: e.title, day: e.day, month: e.month, year: e.year ?? null, person: e.person_id ?? null,
});
export const deleteEvent = (id) => rpc('admin_event_delete', { event: id });
export const announceEvent = (id) => invoke({ action: 'announce', event: id });
