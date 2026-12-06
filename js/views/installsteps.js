// What to do by hand, one short sentence per drawing. Menu texts differ between versions, so the sentences name the
// word to look for instead of the whole line.
// Nobody is ever sent to an address bar: what people copy there is the whole message, the browser takes that for a
// search, and the personal code would end up at a search engine.
// The texts are German and marked here; js/views/install.js translates them where they are shown.
import { mark, t } from '../i18n.js';
import { drawMenu, drawRow, drawDialog, drawHome, drawShare, drawAdd, drawMessage, drawField } from './installart.js';

const home = { art: drawHome, text: mark('Auf deinem Startbildschirm liegt jetzt dieses Zeichen. Tippe ab jetzt immer darauf.') };

const ONLY_HERE = mark('Bitte nur in dieses Feld, nicht oben in die Adresszeile und nicht in eine Suche.');

const STEPS = {
  chrome: {
    steps: [
      { art: () => drawMenu(), text: mark('Tippe auf die drei Punkte. Sie sind oben rechts. Bei manchen Handys sind sie unten.') },
      { art: () => drawRow(mark('… installieren'), 'phone'),
        text: mark('Tippe auf die Zeile, in der „Installieren“ oder „Startbildschirm“ steht.'),
        hint: mark('Du findest sie nicht? Steht dort etwas mit „in Chrome öffnen“, tippe zuerst darauf und fang wieder bei 1 an.') },
      { art: () => drawDialog(mark('Installieren'), mark('Abbrechen')), text: mark('Tippe auf „Installieren“. Nicht auf „Verknüpfung“.'),
        hint: mark('Steht da „bereits installiert“? Dann ist die App schon auf deinem Handy.') },
      home,
    ],
  },
  samsung: {
    steps: [
      { art: () => drawMenu({ bottom: true, lines: true }), text: mark('Tippe unten rechts auf die drei Striche.') },
      { art: () => drawRow(mark('Seite hinzufügen zu'), 'plus'), text: mark('Tippe auf „Seite hinzufügen zu“ und dann auf „Startbildschirm“.') },
      { art: () => drawDialog(mark('Hinzufügen'), mark('Abbrechen')), text: mark('Tippe auf „Hinzufügen“ oder „Installieren“.'),
        hint: mark('Warnt dein Handy vor der App? Dann tippe unten auf „Später“ und frag die Person, die dir den Link geschickt hat.') },
      home,
    ],
  },
  firefox: {
    steps: [
      { art: () => drawMenu(), text: mark('Tippe auf die drei Punkte. Sie sind oben oder unten rechts.') },
      { art: () => drawRow(mark('… installieren'), 'phone'), text: mark('Tippe auf die Zeile, in der „Installieren“ oder „Startbildschirm“ steht.') },
      { art: () => drawDialog(mark('Hinzufügen'), mark('Abbrechen')), text: mark('Tippe auf „Hinzufügen“.') },
      home,
    ],
  },
  ios: {
    steps: [
      { art: drawShare, text: mark('Tippe auf das Teilen-Zeichen: ein Kästchen mit einem Pfeil nach oben.'),
        hint: mark('Du siehst es nicht? Dann tippe auf die drei Punkte und danach auf „Teilen“.') },
      { art: () => drawRow(mark('Zum Home-Bildschirm'), 'plus'), text: mark('Wische in der Liste nach oben und tippe auf „Zum Home-Bildschirm“.') },
      { art: drawAdd, text: mark('Tippe oben rechts auf „Hinzufügen“.') },
      { art: drawHome, text: mark('Öffne die Wunschliste über das neue Zeichen. Sie fragt dich einmal nach deinem Link.') },
      { art: () => drawMessage(mark('Kopieren')), text: mark('Geh zu der Nachricht mit deinem Link. Drück lange darauf und tippe auf „Kopieren“.') },
      { art: () => drawField(mark('Einsetzen')), hint: ONLY_HERE,
        text: mark('Geh zurück in die Wunschliste. Drück lange in das Feld „Dein Link oder Code“, tippe auf „Einsetzen“ und dann auf „Los geht’s“.') },
    ],
  },
  desktop: {
    note: mark('Am Computer brauchst du keine App: Die Seite im Browser reicht. Fürs Handy: Tippe dort in deiner Nachricht auf den Link.'),
    steps: [],
  },
};

// A window inside another app cannot install anything. The way out is its menu; the real browser then asks for the link
// on our own sign-in page. canCopy: this device knows the code, so the page has a button that copies the bare link.
function otherBrowser(apple, canCopy) {
  const paste = apple ? mark('Einsetzen') : mark('Einfügen');
  const asks = t('Die Wunschliste öffnet sich noch einmal und fragt nach deinem Link.');
  const intoField = apple
    ? t('Drück lange in das Feld „Dein Link oder Code“, tippe auf „Einsetzen“ und dann auf „Los geht’s“.')
    : t('Drück lange in das Feld „Dein Link oder Code“, tippe auf „Einfügen“ und dann auf „Los geht’s“.');
  const copyFromMessage = t('Geh zu der Nachricht mit deinem Link, drück lange darauf und tippe auf „Kopieren“.');
  return {
    note: t('Diese Seite ist in einer anderen App geöffnet. Von hier geht das Installieren nicht. So klappt es:'),
    steps: [
      ...(canCopy ? [{ copy: true, text: t('Tippe hier auf „Link kopieren“.') }] : []),
      { art: () => drawMenu(), text: t('Tippe auf die drei Punkte. Sie sind oben oder unten am Rand.') },
      { art: () => drawRow(mark('… öffnen'), 'out'),
        text: apple ? t('Tippe auf „In Safari öffnen“ oder „Im Browser öffnen“.') : t('Tippe auf „In Chrome öffnen“ oder „Im Browser öffnen“.'),
        hint: t('Du findest das nicht? Frag die Person, die dir den Link geschickt hat.') },
      ...(canCopy ? [] : [{ art: () => drawMessage(mark('Kopieren')), text: `${asks} ${copyFromMessage}` }]),
      { art: () => drawField(paste), text: canCopy ? `${asks} ${intoField}` : `${t('Geh zurück zur Wunschliste.')} ${intoField}`, hint: t(ONLY_HERE) },
    ],
  };
}

// Who came with the invitation link of a circle has no message with a link of their own: on an iPhone, where the app asks
// for it once, the page has to hand it out first.
function copyFirst() {
  const { steps } = STEPS.ios;
  return { steps: [
    { copy: true, text: t('Tippe hier auf „Link kopieren“. Das ist dein eigener Link, den brauchst du gleich.') },
    ...steps.slice(0, 4),
    { ...steps[5], text: t('Drück lange in das Feld „Dein Link oder Code“, tippe auf „Einsetzen“ und dann auf „Los geht’s“.') },
  ] };
}

export function stepsFor(kind, { canCopy = false, ownMessage = true } = {}) {
  if (kind.endsWith('-inapp')) return otherBrowser(kind === 'ios-inapp', canCopy);
  if (kind === 'ios' && canCopy && !ownMessage) return copyFirst();
  return STEPS[kind] || STEPS.chrome;
}
