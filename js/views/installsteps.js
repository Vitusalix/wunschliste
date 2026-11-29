// What to do by hand, one short sentence per drawing. Menu texts differ between versions, so the sentences name the
// word to look for instead of the whole line.
import { drawMenu, drawRow, drawDialog, drawHome, drawShare, drawAdd, drawMessage, drawAddress } from './installart.js';

const home = { art: drawHome, text: 'Auf deinem Startbildschirm liegt jetzt dieses Zeichen. Tippe ab jetzt immer darauf.' };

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
        hint: 'Warnt dein Handy vor der App? Dann öffne den Link aus deiner Nachricht lieber in Chrome.' },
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
      { art: () => drawMessage('Kopieren'), text: 'Geh zu der Nachricht mit deinem Link. Drück lange darauf und tippe auf „Kopieren“. '
        + 'Füge ihn dann in der Wunschliste ein.' },
    ],
  },
  'android-inapp': {
    note: 'Diese Seite ist in einer anderen App geöffnet. Von hier geht das Installieren nicht, aber so:',
    steps: [
      { art: () => drawMessage('Kopieren'), text: 'Geh zurück zu der Nachricht mit deinem Link. Drück lange darauf und tippe auf „Kopieren“.' },
      { art: () => drawAddress('Einfügen'), text: 'Öffne Chrome. Drück lange in die Zeile ganz oben, tippe auf „Einfügen“ und dann auf der Tastatur auf „Los“ oder ↵.' },
    ],
  },
  'ios-inapp': {
    note: 'Diese Seite ist in einer anderen App geöffnet. Von hier geht es nicht, aber so:',
    steps: [
      { art: () => drawMessage('Kopieren'), text: 'Geh zurück zu der Nachricht mit deinem Link. Drück lange darauf und tippe auf „Kopieren“.' },
      { art: () => drawAddress('Einsetzen'), text: 'Öffne Safari. Drück lange in die Adresszeile, tippe auf „Einsetzen“ und dann auf der Tastatur auf „Öffnen“.' },
    ],
  },
  desktop: {
    note: 'Am Computer brauchst du keine App: Die Seite im Browser reicht. Fürs Handy öffne dort deinen persönlichen Link.',
    steps: [],
  },
};

export function stepsFor(kind) {
  return STEPS[kind] || STEPS.chrome;
}
