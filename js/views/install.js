// "App installieren": one screen at a time, one big button, for people who do not like technology.
// js/install.js knows where the person is; this file only shows it. Other browsers get drawn steps instead of a dialog.
import { h, toast } from '../ui.js';
import { t, mark } from '../i18n.js';
import { state } from '../store.js';
import { savedCode, inviteLink } from '../supa.js';
import { cameByGroupLink } from '../join.js';
import { kind, screen, hasOffer, isStandalone, secondsWaited, onInstallChange, begin, byHand, later, seen } from '../install.js';
import { WAIT_SECONDS } from '../installplan.js';
import { stepsFor } from './installsteps.js';
import { drawDialog } from './installart.js';

const apple = kind.startsWith('ios');
// Texts that say computer or phone: one whole sentence for each, translated where they are drawn.
const byDevice = (computer, phone) => t(kind === 'desktop' ? computer : phone);

const button = (label, onClick, style = 'primary huge') => h('button', { class: `btn ${style}`, type: 'button', onClick }, t(label));
const quiet = (label, onClick) => button(label, onClick, 'ghost wide');
const lead = (...text) => h('p', { class: 'lead' }, text);
const home = () => { location.replace('#/'); };
const laterButton = () => button(mark('Später'), () => {
  later();
  home();
  toast(t('Du findest das jederzeit in der Hilfe: oben rechts auf ? tippen.'));
}, 'ghost later');

// The bare link only, never the message around it: pasted into a browser that is an address and not a search.
let copyFailed = false;
let redraw = () => {};
function ownLink() {
  try {
    const code = savedCode();
    return code ? inviteLink(code) : null;
  } catch { return null; }
}
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch { /* windows inside other apps often forbid it, the old way may still work */ }
  const box = h('textarea', { value: text, readonly: true, class: 'visually-hidden' });
  document.body.append(box);
  box.select();
  let copied = false;
  try { copied = document.execCommand('copy'); } catch { /* then the message has to be copied by hand */ }
  box.remove();
  return copied;
}
function copyButton() {
  const btn = button(mark('Link kopieren'), async () => {
    const link = ownLink();
    if (link && await copyText(link)) btn.textContent = t('Link ist kopiert ✓');
    else {
      copyFailed = true;
      redraw();
    }
  });
  return btn;
}

// The icon as it will look on the home screen.
function appIcon(size = '') {
  return h('div', { class: `install-icon ${size} ${apple ? 'square' : ''}`, 'aria-hidden': 'true' },
    h('img', { src: apple ? 'icons/icon-180.png' : 'icons/icon-maskable-192.png', alt: '', width: 112, height: 112 }),
    h('span', null, 'Wunschliste'));
}

const SCREENS = {
  start: () => [
    appIcon(),
    title(t('Hallo {name}!', { name: state.me.display_name })),
    lead(byDevice(mark('Du bist angemeldet. Hol dir die Wunschliste jetzt als App auf deinen Computer.'),
      mark('Du bist angemeldet. Hol dir die Wunschliste jetzt als App auf dein Handy.'))),
    button(mark('App installieren'), begin),
    h('p', { class: 'muted' }, t('Das kostet nichts. Danach tippst du immer nur noch auf dieses Zeichen.')),
    laterButton(),
  ],
  wait: () => [
    title(t('Einen Moment …')),
    lead(byDevice(mark('Dein Computer macht sich bereit. Das dauert höchstens eine halbe Minute. Lass diese Seite offen.'),
      mark('Dein Handy macht sich bereit. Das dauert höchstens eine halbe Minute. Lass diese Seite offen.'))),
    h('div', { class: 'install-bar', role: 'progressbar', 'aria-label': t('Fortschritt') }, h('span')),
    h('p', { class: 'muted' }, t('Gleich fragt es dich das hier. Tippe dann auf „Installieren“:')),
    drawDialog(mark('Installieren'), mark('Abbrechen')),
    quiet(mark('Lieber Schritt für Schritt'), byHand),
    laterButton(),
  ],
  ready: () => [
    appIcon(),
    title(t('Es kann losgehen')),
    lead(byDevice(mark('Dein Computer fragt gleich noch einmal nach. Tippe dann auf „Installieren“.'),
      mark('Dein Handy fragt gleich noch einmal nach. Tippe dann auf „Installieren“.'))),
    button(mark('Jetzt installieren'), begin),
    laterButton(),
  ],
  asking: () => [
    title(t('Tippe auf „Installieren“')),
    lead(byDevice(mark('Dein Computer zeigt gerade ein Fenster mit dieser Frage:'), mark('Dein Handy zeigt gerade ein Fenster mit dieser Frage:'))),
    drawDialog(mark('Installieren'), mark('Abbrechen')),
    quiet(mark('Ich sehe kein Fenster'), byHand),
  ],
  installing: () => [
    appIcon('busy'),
    title(t('Wird installiert …')),
    lead(t('Das dauert ein paar Sekunden.')),
  ],
  dismissed: () => [
    appIcon(),
    title(t('Nicht schlimm')),
    lead(t('Die App ist noch nicht installiert. Möchtest du es noch einmal versuchen?')),
    button(mark('Nochmal versuchen'), () => (hasOffer() ? begin() : byHand())),
    laterButton(),
  ],
  manual: () => {
    const { note, steps } = stepsFor(kind, { canCopy: Boolean(ownLink()) && !copyFailed, ownMessage: !cameByGroupLink() });
    const installable = steps.length && !kind.endsWith('inapp');
    return [
      title(installable ? t('So geht es Schritt für Schritt') : t('Fast geschafft')),
      hasOffer() ? [lead(t('Es geht jetzt doch mit einem Tippen:')), button(mark('App installieren'), begin)] : null,
      note ? lead(t(note)) : null,
      steps.length ? h('ol', { class: 'install-steps' }, steps.map(({ art, copy, text, hint }, i) => h('li', { class: 'card' },
        h('p', { class: 'lead' }, h('span', { class: 'install-no', 'aria-hidden': 'true' }, String(i + 1)), h('span', null, t(text))),
        copy ? copyButton() : art(),
        hint ? h('p', { class: 'muted' }, t(hint)) : null))) : null,
      installable ? button(mark('Ich sehe das Zeichen'), seen) : null,
      laterButton(),
    ];
  },
  done: () => [
    title(t('Fertig!')),
    lead(t('Ab jetzt tippst du immer auf dieses Zeichen:')),
    appIcon('big'),
    h('p', { class: 'muted' }, doneNote()),
    button(mark('Weiter zur Wunschliste'), () => { seen(); home(); }),
    quiet(mark('Ich sehe das Zeichen nicht'), byHand),
  ],
  inside: () => [
    appIcon(),
    title(t('Alles fertig')),
    lead(t('Du benutzt die Wunschliste schon als App.')),
    button(mark('Zur Wunschliste'), home),
  ],
};

// What to do at the first start from the home screen: whole texts, not pieces glued together.
function doneNote() {
  if (!apple) {
    return t('Es liegt auf deinem Startbildschirm. Siehst du es nicht, warte eine Minute. Oder wische auf dem Startbildschirm nach oben: Dort stehen alle deine Apps.');
  }
  return cameByGroupLink()
    ? t('Beim ersten Öffnen fragt die Wunschliste einmal nach deinem Link. Du findest ihn hier im Browser in der Hilfe (oben rechts auf ? tippen). Kopiere ihn und füge ihn dort in das Feld „Dein Link oder Code“ ein.')
    : t('Beim ersten Öffnen fragt die Wunschliste einmal nach deinem Link. Kopiere dafür die Nachricht, in der er steht, und füge sie dort in das Feld „Dein Link oder Code“ ein.');
}

function title(text) {
  return h('h1', { tabindex: -1 }, text);
}

export function renderInstall() {
  const node = h('div', { class: 'page gate install' });
  let shown = null;
  const draw = () => {
    const name = screen();
    const now = `${name}${hasOffer()}${copyFailed}`;
    if (now !== shown) {
      const first = shown === null;
      shown = now;
      node.replaceChildren(...SCREENS[name]().flat(Infinity).filter(Boolean));
      if (!first) {
        scrollTo(0, 0);
        node.querySelector('h1').focus({ preventScroll: true }); // a screen reader then reads the new screen
      }
    }
    node.querySelector('.install-bar > span')?.style.setProperty('--p', `${Math.round((secondsWaited() / WAIT_SECONDS) * 100)}%`);
  };
  redraw = draw;
  onInstallChange(draw);
  draw();
  return node;
}

// For the help page.
export function installEntry() {
  return isStandalone()
    ? h('p', null, t('Du benutzt die Wunschliste schon als App.'))
    : [h('p', null, t('Dann reicht ein Tippen auf das Zeichen auf deinem Startbildschirm. Die Anleitung zeigt jeden Schritt mit Bild.')),
      h('a', { class: 'btn primary', href: '#/installieren' }, t('App installieren'))];
}
