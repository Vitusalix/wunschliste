// What to do by hand, one short sentence per drawing. Menu texts differ between versions, so the sentences name the
// word to look for instead of the whole line.
// Nobody is ever sent to an address bar: what people copy there is the whole message, the browser takes that for a
// search, and the personal code would end up at a search engine.
import { drawMenu, drawRow, drawDialog, drawHome, drawShare, drawAdd, drawMessage, drawField } from './installart.js';

const home = { art: drawHome, text: 'Auf deinem Startbildschirm liegt jetzt dieses Zeichen. Tippe ab jetzt immer darauf.' };

const ONLY_HERE = 'Bitte nur in dieses Feld, nicht oben in die Adresszeile und nicht in eine Suche.';

const STEPS = {
  chrome: {
    steps: [
      { art: () => drawMenu(), text: 'Tippe auf die drei Punkte. Sie sind oben rechts. Bei manchen Handys sind sie unten.' },
      { art: () => drawRow('… installieren', 'phone'),
        text: 'Tippe auf die Zeile, in der „Installieren“ oder „Startbildschirm“ steht.',
        hint: 'Du findest sie nicht? Steht dort etwas mit „in Chrome öffnen“, tippe zuerst darauf und fang wieder bei 1 an.' },
      { art: () => drawDialog('Installieren', 'Abbrechen'), text: 'Tippe auf „Installieren“. Nicht auf „Verknüpfung“.',
        hint: 'Steht da „bereits installiert“? Dann ist die App schon auf deinem Handy.' },
      home,
    ],
  },
  samsung: {
    steps: [
      { art: () => drawMenu({ bottom: true, lines: true }), text: 'Tippe unten rechts auf die drei Striche.' },
      { art: () => drawRow('Seite hinzufügen zu', 'plus'), text: 'Tippe auf „Seite hinzufügen zu“ und dann auf „Startbildschirm“.' },
      { art: () => drawDialog('Hinzufügen', 'Abbrechen'), text: 'Tippe auf „Hinzufügen“ oder „Installieren“.',
        hint: 'Warnt dein Handy vor der App? Dann tippe unten auf „Später“ und frag die Person, die dir den Link geschickt hat.' },
      home,
    ],
  },
  firefox: {
    steps: [
      { art: () => drawMenu(), text: 'Tippe auf die drei Punkte. Sie sind oben oder unten rechts.' },
      { art: () => drawRow('… installieren', 'phone'), text: 'Tippe auf die Zeile, in der „Installieren“ oder „Startbildschirm“ steht.' },
      { art: () => drawDialog('Hinzufügen', 'Abbrechen'), text: 'Tippe auf „Hinzufügen“.' },
      home,
    ],
  },
  ios: {
    steps: [
      { art: drawShare, text: 'Tippe auf das Teilen-Zeichen: ein Kästchen mit einem Pfeil nach oben.',
        hint: 'Du siehst es nicht? Dann tippe auf die drei Punkte und danach auf „Teilen“.' },
      { art: () => drawRow('Zum Home-Bildschirm', 'plus'), text: 'Wische in der Liste nach oben und tippe auf „Zum Home-Bildschirm“.' },
      { art: drawAdd, text: 'Tippe oben rechts auf „Hinzufügen“.' },
      { art: drawHome, text: 'Öffne die Wunschliste über das neue Zeichen. Sie fragt dich einmal nach deinem Link.' },
      { art: () => drawMessage('Kopieren'), text: 'Geh zu der Nachricht mit deinem Link. Drück lange darauf und tippe auf „Kopieren“.' },
      { art: () => drawField('Einsetzen'), text: 'Geh zurück in die Wunschliste. Drück lange in das Feld „Dein Link oder Code“, tippe auf „Einsetzen“ '
        + 'und dann auf „Los geht’s“.', hint: ONLY_HERE },
    ],
  },
  desktop: {
    note: 'Am Computer brauchst du keine App: Die Seite im Browser reicht. Fürs Handy: Tippe dort in deiner Nachricht auf den Link.',
    steps: [],
  },
};

// A window inside another app cannot install anything. The way out is its menu; the real browser then asks for the link
// on our own sign-in page. canCopy: this device knows the code, so the page has a button that copies the bare link.
function otherBrowser(apple, canCopy) {
  const paste = apple ? 'Einsetzen' : 'Einfügen';
  const asks = 'Die Wunschliste öffnet sich noch einmal und fragt nach deinem Link.';
  const intoField = `Drück lange in das Feld „Dein Link oder Code“, tippe auf „${paste}“ und dann auf „Los geht’s“.`;
  return {
    note: 'Diese Seite ist in einer anderen App geöffnet. Von hier geht das Installieren nicht. So klappt es:',
    steps: [
      ...(canCopy ? [{ copy: true, text: 'Tippe hier auf „Link kopieren“.' }] : []),
      { art: () => drawMenu(), text: 'Tippe auf die drei Punkte. Sie sind oben oder unten am Rand.' },
      { art: () => drawRow('… öffnen', 'out'), text: `Tippe auf „In ${apple ? 'Safari' : 'Chrome'} öffnen“ oder „Im Browser öffnen“.`,
        hint: 'Du findest das nicht? Frag die Person, die dir den Link geschickt hat.' },
      ...(canCopy ? [] : [{ art: () => drawMessage('Kopieren'),
        text: `${asks} Geh zu der Nachricht mit deinem Link, drück lange darauf und tippe auf „Kopieren“.` }]),
      { art: () => drawField(paste), text: canCopy ? `${asks} ${intoField}` : `Geh zurück zur Wunschliste. ${intoField}`, hint: ONLY_HERE },
    ],
  };
}

// Who came with the invitation link of a circle has no message with a link of their own: on an iPhone, where the app asks
// for it once, the page has to hand it out first.
function copyFirst() {
  const { steps } = STEPS.ios;
  return { steps: [
    { copy: true, text: 'Tippe hier auf „Link kopieren“. Das ist dein eigener Link, den brauchst du gleich.' },
    ...steps.slice(0, 4),
    { ...steps[5], text: 'Drück lange in das Feld „Dein Link oder Code“, tippe auf „Einsetzen“ und dann auf „Los geht’s“.' },
  ] };
}

export function stepsFor(kind, { canCopy = false, ownMessage = true } = {}) {
  if (kind.endsWith('-inapp')) return otherBrowser(kind === 'ios-inapp', canCopy);
  if (kind === 'ios' && canCopy && !ownMessage) return copyFirst();
  return STEPS[kind] || STEPS.chrome;
}
