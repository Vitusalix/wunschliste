// What the mails say. Formal and warm, like an invitation card, but on purpose without content: no wish, no chat,
// no name of an event or of a person, only that there is something to look at and the link to the app.
// Each mail comes as plain text and designed (html.ts).
import type { Mail } from './smtp.ts';
import { type Design, renderHtml } from './html.ts';

export const APP_URL = 'https://vitusalix.github.io/wunschliste/';
const AUTOMATIC = 'Diese Mail kommt automatisch von eurer Wunschliste.';
const UNSUBSCRIBE = 'Keine Mails mehr? In der App unter „Termine“ kannst du deine Adresse jederzeit löschen.';
const SIGNED = 'Mit herzlichen Grüßen, deine Wunschliste';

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
    preheader: `Dein Bestätigungscode: ${code}. Er ist 15 Minuten gültig.`,
    icon: '🔑',
    heading: 'Bitte bestätige deine Adresse',
    lines: ['Damit unsere Nachrichten dich zuverlässig erreichen, bitten wir dich, deine Adresse kurz zu bestätigen. Gib dazu bitte den folgenden Code in der Wunschliste ein.'],
    code,
    closing: 'Der Code ist 15 Minuten gültig. Danach kannst du in der App jederzeit einen neuen anfordern.',
    small: ['Du hast keinen Code angefordert? Dann kannst du diese Mail unbeachtet lassen.', AUTOMATIC],
  });
}

export function inviteMail(to: string, link: string): Mail {
  return mail(to, 'Einladung zur Wunschliste', {
    preheader: 'Für dich ist ein Platz an der gemeinsamen Wunschliste deiner Familie reserviert.',
    icon: '✉️',
    heading: 'Einladung zur Wunschliste',
    lines: [
      'Jemand aus deiner Familie hat für dich einen Platz an der gemeinsamen Wunschliste reserviert. Wir freuen uns, dich herzlich dazu einzuladen.',
      'Dort hält jeder seine Wünsche fest. Wer etwas schenken möchte, reserviert es im Stillen, und jede Überraschung bleibt eine Überraschung.',
      'Um deinen Platz einzunehmen, öffne bitte den Link und trage deinen Namen ein. Sobald dich jemand aus der Gruppe bestätigt hat, bist du dabei.',
    ],
    button: { label: 'Platz einnehmen', url: link },
    closing: SIGNED,
    small: ['Du weißt nicht, von wem diese Einladung kommt? Dann kannst du sie unbeachtet lassen, es geschieht nichts.', AUTOMATIC],
  });
}

export function announceMail(to: string): Mail {
  return mail(to, 'Ein neuer Termin in deiner Gruppe', {
    preheader: 'In deiner Gruppe wurde ein neuer Termin eingetragen.',
    icon: '📅',
    heading: 'Ein neuer Termin steht an',
    lines: [
      'In deiner Gruppe wurde ein neuer Termin eingetragen.',
      'Anlass und Datum findest du in der Wunschliste. Damit keine Überraschung verraten wird, nennt diese Mail bewusst keine Einzelheiten. Gern kannst du schon jetzt einen Blick in die Listen werfen.',
    ],
    button: { label: 'Zur Wunschliste', url: APP_URL },
    closing: SIGNED,
    small: [AUTOMATIC, UNSUBSCRIBE],
  });
}

export function remindMail(to: string, weeks: number): Mail {
  const soon = weeks === 1;
  return mail(to, soon ? 'Nur noch eine Woche' : 'Noch drei Wochen', {
    preheader: soon ? 'Eine Erinnerung: Der Termin in deiner Gruppe ist in einer Woche.' : 'Eine Erinnerung an den nächsten Termin in deiner Gruppe.',
    icon: soon ? '🎁' : '⏳',
    heading: soon ? 'In einer Woche ist es so weit' : 'In drei Wochen ist es so weit',
    lines: soon
      ? ['Wir möchten dich daran erinnern, dass der Termin in deiner Gruppe in einer Woche ansteht.',
        'Falls du noch ein Geschenk suchst, ist jetzt ein guter Zeitpunkt für einen Blick in die Wunschliste.']
      : ['Wir möchten dich daran erinnern, dass in deiner Gruppe in drei Wochen ein Termin ansteht.',
        'So bleibt genügend Zeit, in Ruhe ein passendes Geschenk zu wählen. Was sich die anderen wünschen, findest du in der Wunschliste.'],
    button: { label: 'Zur Wunschliste', url: APP_URL },
    closing: SIGNED,
    small: [AUTOMATIC, UNSUBSCRIBE],
  });
}
