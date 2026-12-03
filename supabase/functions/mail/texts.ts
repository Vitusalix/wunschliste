// What the mails say. Warm, but on purpose without content: no wish, no chat, no name of an event or of a person,
// only that there is something to look at and the link to the app. Each mail comes as plain text and designed (html.ts).
import type { Mail } from './smtp.ts';
import { type Design, renderHtml } from './html.ts';

export const APP_URL = 'https://vitusalix.github.io/wunschliste/';
const AUTOMATIC = 'Diese Mail kommt automatisch von eurer Wunschliste.';
const UNSUBSCRIBE = 'Keine Mails mehr? In der App unter „Termine“ kannst du deine Adresse jederzeit löschen.';
const SIGNED = 'Herzlich, deine Wunschliste';

// The group code as the app writes it: 16 letters and digits in groups of four.
export function groupLink(code: string): string | null {
  const bare = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (bare.length !== 16) return null;
  return `${APP_URL}#g=${bare.replace(/(.{4})(?=.)/g, '$1-')}`;
}

// The same content as plain text, for programs that show no HTML.
function plain(d: Design): string {
  return [
    `${d.icon} ${d.heading}`, '',
    ...d.lines.flatMap((l) => [l, '']),
    ...(d.code ? [d.code, ''] : []),
    ...(d.button ? [`${d.button.label}: ${d.button.url}`, ''] : []),
    ...(d.closing ? [d.closing, ''] : []),
    '---',
    ...(d.small ?? []),
  ].join('\n').trim();
}

function mail(to: string, subject: string, d: Design): Mail {
  return { to, subject, text: plain(d), html: renderHtml(d) };
}

export function codeMail(to: string, code: string): Mail {
  return mail(to, `Dein Code für die Wunschliste: ${code}`, {
    preheader: `Dein Code: ${code}. Er hält 15 Minuten.`,
    icon: '🔑',
    heading: 'Fast geschafft',
    lines: ['Nur noch ein kleiner Schritt: Tipp diesen Code in der Wunschliste ein. Dann wissen wir, dass unsere Post wirklich bei dir ankommt.'],
    code,
    closing: 'Der Code gilt 15 Minuten. Danach holst du dir in der App einfach einen neuen.',
    small: ['Du hast keinen Code angefordert? Dann kannst du diese Mail einfach vergessen.', AUTOMATIC],
  });
}

export function inviteMail(to: string, link: string): Mail {
  return mail(to, 'Für dich ist ein Platz frei', {
    preheader: 'Jemand aus deiner Familie hat dir einen Platz an der Wunschliste freigehalten.',
    icon: '✉️',
    heading: 'Für dich ist ein Platz frei',
    lines: [
      'We are pleased to inform you that you have been accepted at Hogwa… ach nee: an der WUNSCHLISTE. Dit wars.',
      'Na gut, fast. Jemand aus deiner Familie hat dir einen Platz an der gemeinsamen Wunschliste freigehalten.',
      'Dort sammeln alle ihre Wünsche. Wer etwas verschenken möchte, reserviert es heimlich, und die Überraschung bleibt eine Überraschung.',
      'Öffne den Link und schreib deinen Namen dazu. Sobald dich jemand aus der Gruppe erkannt hat, bist du dabei.',
    ],
    button: { label: 'Platz einnehmen', url: link },
    closing: SIGNED,
    small: ['Du weißt nicht, von wem das kommt? Dann lösch die Mail einfach, es passiert nichts.', AUTOMATIC],
  });
}

export function announceMail(to: string): Mail {
  return mail(to, 'Da steht etwas Neues im Kalender', {
    preheader: 'In deiner Gruppe gibt es bald etwas zu feiern.',
    icon: '🎉',
    heading: 'Bald gibt es etwas zu feiern',
    lines: [
      'In deiner Gruppe ist ein neuer Termin eingetragen.',
      'Was gefeiert wird und wann, verrät dir die Wunschliste, nicht diese Mail. Ein guter Moment, um schon mal in die Listen zu schauen und Ideen zu sammeln.',
    ],
    button: { label: 'Zur Wunschliste', url: APP_URL },
    closing: SIGNED,
    small: [AUTOMATIC, UNSUBSCRIBE],
  });
}

export function remindMail(to: string, weeks: number): Mail {
  const soon = weeks === 1;
  return mail(to, soon ? 'Nur noch eine Woche' : 'Noch drei Wochen', {
    preheader: soon ? 'Der Termin rückt näher. Jetzt ist der beste Moment.' : 'Genug Zeit für eine richtig gute Idee.',
    icon: soon ? '🎁' : '⏳',
    heading: soon ? 'Noch sieben Mal schlafen' : 'In drei Wochen ist es so weit',
    lines: soon
      ? ['Der Termin in deiner Gruppe rückt näher.',
        'Wenn du noch ein Geschenk suchst, ist jetzt der beste Moment für einen Blick in die Wunschliste, bevor dir jemand die schönste Idee wegreserviert.']
      : ['In deiner Gruppe steht in drei Wochen ein Termin an.',
        'Genug Zeit für eine richtig gute Idee, und noch so früh, dass keine Lieferung zittern muss. Was gewünscht ist, steht in der Wunschliste.'],
    button: { label: soon ? 'Jetzt reinschauen' : 'Zur Wunschliste', url: APP_URL },
    closing: SIGNED,
    small: [AUTOMATIC, UNSUBSCRIBE],
  });
}
