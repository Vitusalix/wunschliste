// Installing the wish list as an app: catches the browser's offer and remembers on this device what the person chose.
// Imports nothing that waits for the network: the offer may come as soon as the page has loaded, and only once.
import { browserKind, afterInvite, shouldOffer, screenFor, afterAsking, WAIT_SECONDS, INSTALL_SECONDS } from './installplan.js';

const KEY = 'wunschliste-install';
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

export const kind = browserKind({ ua: navigator.userAgent, platform: navigator.platform, touchPoints: navigator.maxTouchPoints });
const canOffer = 'onbeforeinstallprompt' in window && !kind.endsWith('-inapp'); // nothing to wait for inside another app

let offer = null; // the browser's own install dialog, good for one use
let step = 'start';
let waited = 0;
let timer = 0;
let redraw = () => {};

function choice() {
  try { return localStorage.getItem(KEY) || ''; } catch { return ''; }
}
function remember(value) {
  try { localStorage.setItem(KEY, value); } catch { /* private mode: asked again next time */ }
}

function go(next) {
  step = next;
  waited = 0;
  clearInterval(timer);
  const limit = { going: WAIT_SECONDS, installing: INSTALL_SECONDS }[next];
  if (limit && (next === 'installing' || (canOffer && !offer))) {
    timer = setInterval(() => {
      if (document.hidden) return;
      waited += 1;
      if (waited < limit) redraw(); // the seconds move on
      else go(next === 'going' ? 'manual' : 'done');
    }, 1000);
  }
  redraw();
}

addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault(); // no second hint from the browser, there is one big button for it
  offer = event;
  if (step === 'going') clearInterval(timer);
  redraw();
});
addEventListener('appinstalled', () => {
  offer = null;
  remember('done');
  go('done');
});

export function screen() {
  return screenFor({ standalone, step, offer: Boolean(offer), canOffer, waited });
}
export const hasOffer = () => Boolean(offer);
export const isStandalone = () => standalone;
export const installDone = () => choice() === 'done';
export const secondsWaited = () => waited;
export const onInstallChange = (fn) => { redraw = fn; };

// Call after someone used their personal link or code on this device.
export function invited() {
  remember(afterInvite(choice()));
}
export function offerInstall() {
  return shouldOffer({ choice: choice(), standalone, kind });
}

// The big button. Must run from a tap: browsers show their dialog only then.
export async function begin() {
  if (!offer) { go('going'); return; }
  const event = offer;
  offer = null;
  go('asking');
  let answer = null;
  try {
    await event.prompt();
    answer = (await event.userChoice)?.outcome;
  } catch (error) {
    console.warn('install dialog failed', error);
  }
  if (step === 'asking') go(afterAsking(answer)); // "installed" or a tap on the page may have been faster
}

export const byHand = () => go('manual');
export function later() {
  remember('later');
  go('start');
}
// Someone says they see the icon (browsers other than Chrome do not tell).
export function seen() {
  remember('done');
  go('done');
}
