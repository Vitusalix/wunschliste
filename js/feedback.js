// Feedback (021): send it, read the own tickets, the dot at the "?" for an answer or a new status, and for admins the
// ticket list. What goes along by itself: the kind of page the person came from (never whose list), device, version, language.
import { mark, lang, t, tn } from './i18n.js';
import { sb } from './supa.js';
import { state } from './store.js';
import { VERSION } from './version.js';
import { pageKind, deviceLabel } from './reportrules.js';

export const KINDS = { bug: mark('Fehler'), annoy: mark('Stört mich'), idea: mark('Wunsch oder Idee') };
export const STATUS = { new: mark('Neu'), doing: mark('In Arbeit'), done: mark('Erledigt'), dropped: mark('Verworfen') };
export const PAGES = {
  home: mark('Übersicht'), me: mark('Meine Wünsche'), list: mark('Liste von jemandem'), chat: mark('Chat'), chats: mark('Chats'),
  admin: mark('Verwaltung'), help: mark('Hilfe'), dates: mark('Termine'), money: mark('Geld'), install: mark('Installieren'),
  start: mark('Anmeldung'), other: mark('Sonstiges'),
};

// The page before "Hilfe", because that is where the feedback is about; "Hilfe" itself only if the app opened there.
let lastPage = null;
const note = () => { const kind = pageKind(location.hash, state.me?.id); if (kind !== 'help') lastPage = kind; };
addEventListener('hashchange', note);
note();
export const feedbackPage = () => lastPage || 'help';

const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const feedbackContext = () => ({ page: feedbackPage(), device: deviceLabel(navigator.userAgent, installed()),
  app_version: VERSION, lang: lang() });

async function call(name, args) {
  const { data, error } = await sb.rpc(name, args);
  if (error) throw error;
  return data;
}

// Sends it, then asks the mail and push functions to tell the admins (once; a failed one does not undo the feedback).
// The push (028, tag 'feedback') leads to #/admin/rueckmeldungen and goes to every admin device but the writer's.
export async function sendFeedback(kind, body) {
  const id = await call('feedback_send', { kind, body, ...feedbackContext() });
  sb.functions.invoke('mail', { body: { action: 'feedback', ticket: id } }).catch((e) => console.warn('feedback mail', e));
  sb.functions.invoke('notify', { body: { feedback: id } }).catch((e) => console.warn('feedback push', e));
  return id;
}

export const myFeedback = () => call('feedback_mine');

// ---------- the dot at the "?" ----------
let news = 0;
const listeners = new Set();
export const feedbackNews = () => news;
export function onNews(fn) { listeners.add(fn); }
function setNews(n) {
  news = n || 0;
  listeners.forEach((fn) => fn(news));
  document.querySelectorAll('.help-news').forEach((dot) => { dot.hidden = !news; });
}
export async function loadNews() {
  try { setNews(await call('feedback_news')); } catch (e) { console.warn('feedback news', e); } // without 021 simply no dot
}
export async function markSeen() {
  if (!news) return;
  setNews(0);
  await call('feedback_seen').catch((e) => console.warn('feedback seen', e));
}

// ---------- admins ----------
export const adminTickets = () => call('admin_feedback_list');
export const adminErrors = () => call('admin_errors_list');
export const setTicket = (ticket, status, answer) => call('admin_feedback_set', { ticket, new_status: status, new_answer: answer });
export const setError = (error, status) => call('admin_error_set', { error, new_status: status });

// ---------- the red dot at "Verwaltung" (Vitus 08.12.): feedback nobody has looked at yet, status "new" ----------
// Asked at start and then at most every 30 s while something changes; the ticket list itself counts again after a change.
let fresh = 0;
let lookedAt = 0;
const LOOK_MS = 30_000;
export const newTickets = () => fresh;
export const countNew = (tickets) => (tickets || []).filter((x) => x.status === 'new').length;
export const newTicketsText = (n) => tn(n, '{n} neue Rückmeldung', '{n} neue Rückmeldungen');
export function showNewTickets(n) {
  fresh = n || 0;
  document.querySelectorAll('.admin-dot').forEach((dot) => { dot.hidden = !fresh; });
  document.querySelectorAll('.tickets-hint').forEach((hint) => {
    hint.hidden = !fresh;
    hint.querySelector('.tickets-hint-text').textContent = newTicketsText(fresh);
  });
}
export async function lookForNewTickets(force = false) {
  if (!state.me?.is_admin || (!force && Date.now() - lookedAt < LOOK_MS)) return;
  lookedAt = Date.now();
  try { showNewTickets(countNew(await adminTickets())); } catch (e) { console.warn('new tickets', e); } // without 021: no dot
}
export const adminDotLabel = () => t('neue Rückmeldungen');
