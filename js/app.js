// Start-up and hash router.
import { h, toast, friendlyError } from './ui.js';
import { invited, offerInstall } from './install.js';
import { personal, OWN_LINK } from './ownlink.js';
import { topBar, tabBar } from './chrome.js';
import { sb, loadMe, claimCode, extractCode } from './supa.js';
import { state, onChange, loadAll, startRealtime, actions, canTranslate, caresFor, person } from './store.js';
import { t, setLang, lang, pickedBeforeSignIn } from './i18n.js';
import { langOf } from './trtext.js';
import { renderGate, renderClaiming } from './views/gate.js';
import { renderHome } from './views/home.js';
import { renderMyList, openWishForm } from './views/mylist.js';
import { findUrl } from './preview.js';
import { readShare, SHARE_KEYS } from './share.js';
import { openImport } from './views/import.js';
import { renderList } from './views/list.js';
import { mountChat } from './views/chat.js';
import { renderChats } from './views/chats.js';
import { rememberGroup } from './chatgroups.js';
import { startWorker } from './push.js';
import { renderAdmin } from './views/admin.js';
import { renderHelp } from './views/help.js';
import { renderTermine } from './views/termine.js';
import { renderMoney } from './views/money.js';
import { renderInstall } from './views/install.js';
import { renderJoin } from './views/join.js';
import { joinBanner, placeBanner, watchJoins } from './views/joinadmin.js';
import { joinStatus, askedCode, settle } from './join.js';
import { groupCodeIn } from './joinrules.js';
import { startReports } from './errors.js';
import { mountDirect } from './views/direct.js';
import { loadNews, lookForNewTickets } from './feedback.js';
import { jumpToTickets } from './views/tickets.js';
import { renderNews } from './views/news.js';
import { renderShopping } from './views/shopping.js';

const root = document.getElementById('app');
let current = { key: null, update: null };

function route() {
  const hash = location.hash.replace(/^#\/?/, '');
  const parts = hash.split('/').filter(Boolean);
  if (parts[0] === 'me') return { key: 'me' };
  if (parts[0] === 'p' && parts[1] === state.me?.id) return { key: 'me' };
  // #/p/<id>/pflegen: the list of a child I look after, to edit (025)
  if (parts[0] === 'p' && parts[1] && parts[2] === 'pflegen') return { key: `care:${parts[1]}` };
  // #/p/<id>/chat/<circle>: the chat of that group (a push notice links there, 023); without the group the one picked last
  if (parts[0] === 'p' && parts[1]) return { key: parts[2] === 'chat' ? `chat:${parts[1]}` : `list:${parts[1]}`, circle: parts[2] === 'chat' ? parts[3] : null };
  if (parts[0] === 'chats') return { key: 'chats', two: parts[1] === 'zwei' };
  if (parts[0] === 'dm' && parts[1]) return { key: `dm:${parts[1]}` }; // a chat between two (031), also from a push
  if (parts[0] === 'admin') return { key: 'admin', tickets: parts[1] === 'rueckmeldungen' }; // a push about new feedback
  if (parts[0] === 'hilfe') return { key: 'help' };
  if (parts[0] === 'neuigkeiten') return { key: 'news' }; // news to everyone (026), also from a push
  if (parts[0] === 'termine') return { key: 'termine' };
  if (parts[0] === 'geld') return { key: 'money' };
  if (parts[0] === 'einkauf') return { key: 'shopping' };
  if (parts[0] === 'installieren') return { key: 'install' };
  return { key: 'home' };
}

// Chats keep their field for writing at the bottom, instead of the tab bar.
const isChat = (key) => /^(chat|dm):/.test(key || '');

// Which tab of the bottom bar is lit for a screen (none for help and admin).
function tabOf(key) {
  if (key === 'home' || key.startsWith('list:') || key.startsWith('care:')) return 'home';
  return key === 'me' || key === 'chats' || key === 'shopping' ? key : null;
}

// New screen: its cards and tiles get a running number so they can appear one after another.
function markEntrance(main) {
  main.classList.add('enter');
  main.querySelectorAll('.cards > li, .strip > *').forEach((el, i) => el.style.setProperty('--i', Math.min(i, 12)));
}

function render(force = false) {
  if (!state.me) return;
  const { key, circle, tickets, two } = route();
  if (!state.loaded) {
    root.replaceChildren(topBar(), h('div', { class: 'page' }, h('p', { class: 'muted' }, t('Lädt …'))));
    return;
  }
  // The chat keeps its composer and the own list its quick add field; only what they show is refreshed.
  if (!force && key === current.key && current.update) {
    root.querySelector('main')?.classList.remove('enter'); // replaced cards must not make their entrance again
    current.update();
    root.querySelector('.tabbar')?.replaceWith(tabBar(tabOf(key)));
    root.querySelector('.join-slot')?.replaceWith(joinBanner(key));
    return;
  }
  let view;
  let update = null;
  if (key === 'me') {
    view = renderMyList();
    update = view.refresh || null;
  } else if (key.startsWith('care:')) { // no longer a caretaker (or never): the list as the givers see it
    view = caresFor(key.slice(5)) && person(key.slice(5)) ? renderMyList(key.slice(5)) : renderList(key.slice(5));
    update = view.refresh || null;
  } else if (key.startsWith('list:')) view = renderList(key.slice(5));
  else if (key.startsWith('chat:')) {
    if (circle) { // checked against my groups when the chat opens; the address loses it, so a switch in the chat stays
      rememberGroup(key.slice(5), circle);
      history.replaceState(null, '', `${location.pathname}${location.search}#/p/${key.slice(5)}/chat`);
    }
    ({ node: view, update } = mountChat(key.slice(5)));
  }
  else if (key.startsWith('dm:')) ({ node: view, update } = mountDirect(key.slice(3)));
  else if (key === 'chats') view = renderChats(two);
  else if (key === 'admin') {
    view = renderAdmin(() => render(true));
    if (tickets) { // once: the address loses it, the list of people still loading must not pull the page back down
      history.replaceState(null, '', `${location.pathname}${location.search}#/admin`);
      setTimeout(jumpToTickets, 0);
      setTimeout(jumpToTickets, 900);
    }
  }
  else if (key === 'help') view = renderHelp();
  else if (key === 'news') view = renderNews();
  else if (key === 'termine') view = renderTermine(() => render(true));
  else if (key === 'money') view = renderMoney();
  else if (key === 'shopping') view = renderShopping();
  else if (key === 'install') {
    view = renderInstall();
    update = () => {}; // it redraws itself
  }
  else view = renderHome();
  const main = h('main', null, view);
  placeBanner(main, key);
  if (key !== current.key) {
    scrollTo(0, 0);
    markEntrance(main);
  }
  current = { key, update };
  if (key === 'install') root.replaceChildren(main); // nothing else to tap by mistake
  else root.replaceChildren(topBar(), main, ...(isChat(key) ? [] : [tabBar(tabOf(key))]));
}

// The app speaks the person's language (persons.lang, chosen under "Darstellung"). A switch draws everything again.
let langKnown = false; // not before the person's own language is loaded (and a choice made before sign-in handed on)
function followLang() {
  if (langKnown) setLang(langOf(state.me));
}

// The chat is drawn again too; what is typed in it stays.
function redraw() {
  const typed = isChat(current.key) ? root.querySelector('main textarea')?.value : null;
  render(true);
  const box = typed ? root.querySelector('main textarea') : null;
  if (box && !box.value) { box.value = typed; box.dispatchEvent(new Event('input')); }
}

async function enter() {
  state.me = await loadMe();
  if (!state.me) return false;
  const picked = pickedBeforeSignIn() ? lang() : null;
  root.replaceChildren(h('div', { class: 'page' }, h('p', { class: 'muted' }, t('Lädt …'))));
  onChange(() => { followLang(); render(); });
  addEventListener('hashchange', () => render(true));
  // Colors follow by themselves; the chat is left alone so a half-typed message is never lost.
  addEventListener('wishlist-look', () => { if (!isChat(current.key)) render(true); });
  watchJoins(() => render());
  await loadAll();
  // Chosen on the screen before sign-in: from now on that is the person's language, on every device.
  if (picked && canTranslate() && picked !== langOf(state.me)) await actions.setLang(picked).catch((e) => console.warn('language not saved', e));
  langKnown = true;
  followLang();
  startRealtime();
  startReports((name, args) => sb.rpc(name, args), () => state.me?.id); // errors without content (js/errors.js)
  loadNews();
  lookForNewTickets(true); // admins: the red dot at "Verwaltung"
  onChange(() => lookForNewTickets());
  // Tapping a chat notice while the app is open jumps to that chat.
  startWorker((hash) => { location.hash = hash; });
  if (pendingShare) goTo('#/me');
  else if (offerInstall()) goTo('#/installieren');
  else if (route().key === 'install') goTo('#/'); // an old address or bookmark must not bring it back
  render(true);
  if (pendingShare) {
    if (pendingShare.list) openImport(pendingShare.list);
    else openWishForm(null, pendingShare);
    pendingShare = null;
  }
  if (refusedShare) toast(t(OWN_LINK), 'error');
  refusedShare = false;
  return true;
}

function goTo(hash) {
  history.replaceState(null, '', `${location.pathname}${location.search}${hash}`);
}

// Android "Teilen -> Wunschliste" opens ./?share_url=…&share_text=…&share_title=… (see manifest share_target). sw.js answers
// that address with the plain page, so the text does not go to the server. A list opens the import, nothing is sent by itself.
let pendingShare = null;
let refusedShare = false; // a personal link shared to the app never becomes a wish
function takeShare() {
  const params = new URLSearchParams(location.search);
  const shared = { url: params.get('share_url'), text: params.get('share_text'), title: params.get('share_title') };
  const pieces = Object.values(shared).filter(Boolean);
  if (!pieces.length) return;
  for (const key of SHARE_KEYS) params.delete(key);
  const query = params.toString();
  history.replaceState(null, '', `${location.pathname}${query ? `?${query}` : ''}${location.hash || '#/'}`);
  refusedShare = personal(...pieces, pieces.join(' '));
  if (refusedShare) return;
  pendingShare = readShare(shared, findUrl);
}

async function start() {
  try {
    takeShare();
    const hash = location.hash;
    const group = groupCodeIn(hash); // the invitation link of a circle, see views/join.js
    if (/[#&]k=/.test(hash)) {
      root.replaceChildren(renderClaiming());
      try {
        await claimCode(extractCode(hash));
        invited();
      } catch (error) {
        toast(friendlyError(error), 'error');
      }
      goTo('#/');
    }
    const { data } = await sb.auth.getSession();
    if (data.session && await settle()) invited();
    if (data.session && await enter()) {
      if (group) {
        if (groupCodeIn(location.hash)) goTo('#/');
        toast(t('Du bist schon dabei.'));
      }
      return;
    }
    const setup = location.hash === '#setup';
    const onReady = async () => {
      if (!setup) invited();
      try {
        if (!(await enter())) toast(t('Anmeldung fehlgeschlagen. Bitte nochmal versuchen.'), 'error');
      } catch (error) {
        showError(error);
      }
    };
    const join = (code, status) => { before = () => join(code, status); root.replaceChildren(renderJoin({ code, status, onReady, onGone: gate })); };
    const gate = () => { before = gate; root.replaceChildren(renderGate(onReady, { setup, onGroupCode: (code) => join(code, 'none') })); };
    const status = data.session && !setup ? await joinStatus() : 'none';
    if (group || status !== 'none') join(group || askedCode(), status);
    else gate();
  } catch (error) {
    showError(error);
  }
}

function showError(error) {
  console.error(error);
  root.replaceChildren(h('div', { class: 'page gate' },
    h('h1', null, t('Hoppla')),
    h('p', null, friendlyError(error)),
    h('button', { class: 'btn primary', type: 'button', onClick: () => location.reload() }, t('Neu laden'))));
}

// The screen before sign-in that is showing (sign-in or joining a circle), to draw it again in the other language.
let before = null;
addEventListener('wishlist-lang', () => { if (state.me) redraw(); else before?.(); });

// Another invitation link in the same window: start again.
addEventListener('hashchange', () => { if (groupCodeIn(location.hash)) location.reload(); });

start();
