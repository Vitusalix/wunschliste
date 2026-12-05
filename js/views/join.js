// Coming in with the invitation link of a circle: type a name, wait until an admin says who it is, done.
// Nothing here tells anything about the circle; before the answer the server gives nothing away anyway.
import { h, field, busy, toast, friendlyError } from '../ui.js';
import { logo } from '../logo.js';
import { personal, OWN_LINK_FIX } from '../ownlink.js';
import { kind } from '../install.js';
import { joinStatus, ask, takeBack, finish, settle, askedName, askedCode } from '../join.js';
import { tidyName, letMeInText } from '../joinrules.js';
import { renderClaiming, langSwitch } from './gate.js';
import { t, mark } from '../i18n.js';

const POLL = 10000;
const ASK_THEM = mark('Frag die Person, die dir den Link geschickt hat.');

const button = (label, onClick, style = 'primary wide') => h('button', { class: `btn ${style}`, type: 'button', onClick }, label);
const head = (title) => [h('div', { class: 'gate-star', 'aria-hidden': 'true' }, logo()), h('h1', { tabindex: -1 }, title)];
const foot = () => langSwitch();

// code: from the link, or '' if this device only comes back to see how far things are.
// onReady: this device is a person now. onGone: there is nothing to wait for and no link, so the normal sign-in page.
export function renderJoin({ code, status, onReady, onGone }) {
  const node = h('div', { class: 'page gate join' });
  let timer = 0;
  let asking = false;
  const link = () => code || askedCode();

  const show = (...content) => {
    const first = !node.childElementCount;
    node.replaceChildren(...content.flat(Infinity).filter(Boolean));
    if (!first) node.querySelector('h1')?.focus({ preventScroll: true });
  };
  const stop = () => {
    clearInterval(timer);
    timer = 0;
  };

  // A window inside another app forgets everything. Whoever waits there would have to start again in the real browser.
  const otherBrowser = () => {
    const apple = kind.startsWith('ios');
    show(head(t('Einen Schritt vorher')),
      h('p', { class: 'lead' }, t('Diese Seite ist in einer anderen App geöffnet. Öffne sie zuerst in deinem richtigen Browser:')),
      h('p', { class: 'lead' }, t('Tippe auf die drei Punkte oder das Teilen-Zeichen und dann auf „In {browser} öffnen“ oder „Im Browser öffnen“.',
        { browser: apple ? 'Safari' : 'Chrome' })),
      button(t('Das finde ich nicht, hier weitermachen'), form, 'ghost wide'), foot());
  };

  const form = () => {
    stop();
    const name = h('input', { maxlength: 40, autocomplete: 'given-name', placeholder: t('Dein Vorname'), value: askedName() });
    const go = h('button', { class: 'btn primary wide', type: 'submit' }, t('Weiter'));
    const box = h('form', { class: 'stack' }, field(t('Wie heißt du?'), name, t('So sehen dich die anderen.')), go);
    box.addEventListener('submit', (event) => {
      event.preventDefault();
      const wanted = tidyName(name.value);
      if (!wanted) {
        toast(t('Bitte schreib deinen Namen.'), 'error');
        return;
      }
      if (personal(wanted)) {
        toast(t(OWN_LINK_FIX), 'error');
        return;
      }
      busy(go, async () => {
        const now = await ask(link(), wanted);
        history.replaceState(null, '', `${location.pathname}${location.search}#/`);
        await react(now);
      });
    });
    show(head(t('Schön, dass du da bist!')),
      h('p', null, t('Das ist unsere private Wunschliste. Schreib deinen Namen. Die Person, die dich eingeladen hat, gibt dich dann frei.')),
      h('div', { class: 'card' }, box),
      h('p', { class: 'muted small' }, t('Du hast schon einen eigenen Link bekommen? Dann benutze bitte den.')),
      foot());
  };

  const wait = () => {
    if (!timer) timer = setInterval(() => { if (!document.hidden) look(); }, POLL);
    if (node.querySelector('.join-wait')) return; // it is on the screen already
    const name = askedName();
    show(head(name ? t('Fast geschafft, {name}!', { name }) : t('Fast geschafft!')),
      h('p', { class: 'lead join-wait' }, t('Jetzt muss dich noch jemand freigeben. Das kann ein bisschen dauern.')),
      button(t('Bescheid sagen'), tell),
      h('p', null, t('Du kannst die Seite schließen. Tippe später einfach noch einmal auf den Link in deiner Nachricht, dann geht es hier weiter.')),
      h('p', { class: 'muted small' }, t('Bitte leg die Wunschliste erst danach auf deinen Startbildschirm.')),
      link() ? button(t('Name ändern'), () => busy(null, async () => {
        await takeBack();
        form();
      }), 'ghost') : null,
      foot());
  };

  const tell = async () => {
    const text = letMeInText(askedName() || t('ich'));
    if (navigator.share) {
      try { await navigator.share({ text }); } catch { /* closed without choosing */ }
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      toast(t('Nachricht kopiert. Schick sie der Person, die dich eingeladen hat.'));
    } catch {
      toast(t('Bitte sag der Person Bescheid, die dich eingeladen hat.'));
    }
  };

  const sorry = (text) => {
    stop();
    show(head(t('Das hat nicht geklappt')), h('p', { class: 'lead' }, t(text)), h('p', { class: 'lead' }, t(ASK_THEM)), foot());
  };

  async function react(now) {
    if (now === 'waiting') wait();
    else if (now === 'declined') sorry(mark('Deine Anfrage wurde nicht angenommen.'));
    else if (now === 'here') {
      await settle();
      await ready();
    }
    else if (now === 'accepted') {
      stop();
      show([...renderClaiming().childNodes]);
      if (await finish()) await ready();
      else sorry(mark('Für dich gibt es inzwischen einen eigenen Link.'));
    } else if (timer) sorry(mark('Deine Anfrage gibt es nicht mehr.'));
    else if (!link()) onGone();
    else if (kind.endsWith('-inapp')) otherBrowser();
    else form();
  }

  async function ready() {
    stop();
    document.removeEventListener('visibilitychange', back);
    removeEventListener('online', back);
    await onReady();
  }

  // Quiet: without a connection the page simply keeps waiting.
  async function look() {
    // Drawn again in the other language (js/app.js): only the new page keeps asking.
    if (!node.isConnected) {
      stop();
      document.removeEventListener('visibilitychange', back);
      removeEventListener('online', back);
      return;
    }
    if (asking) return;
    asking = true;
    try {
      await react(await joinStatus());
    } catch (error) {
      console.warn('join status failed', error);
      if (!node.querySelector('.join-wait')) show(head(t('Einen Moment')), h('p', { class: 'lead' }, friendlyError(error)), button(t('Nochmal versuchen'), look), foot());
      else if (!timer) timer = setInterval(() => { if (!document.hidden) look(); }, POLL);
    } finally {
      asking = false;
    }
  }
  const back = () => { if (!document.hidden && (timer || node.querySelector('.join-wait'))) look(); };
  document.addEventListener('visibilitychange', back);
  addEventListener('online', back);

  react(status).catch((error) => {
    console.error(error);
    show(head(t('Einen Moment')), h('p', { class: 'lead' }, friendlyError(error)), button(t('Nochmal versuchen'), look), foot());
  });
  return node;
}
