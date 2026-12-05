// What the mails say. Formal and warm, like an invitation card, but on purpose without content: no wish, no chat,
// no name of an event or of a person, only that there is something to look at and the link to the app.
// Each mail comes as plain text and designed (html.ts). From 1 to 26 December (Berlin time) every mail wears the Christmas
// look, like the app. A reminder whose day falls on 24 to 26 December gets its own Christmas words. That says no more than
// the date the reminder already gives away.
import type { Mail } from './smtp.ts';
import { type Design, renderHtml } from './html.ts';

export const APP_URL = 'https://vitusalix.github.io/wunschliste/';
const AUTOMATIC = 'Diese Mail kommt automatisch von eurer Wunschliste.';
const UNSUBSCRIBE = 'Keine Mails mehr? In der App unter „Termine“ kannst du deine Adresse jederzeit löschen.';

export interface Day { y: number; m: number; d: number }

// Today's calendar day in Germany.
export function berlinDay(now = new Date()): Day {
  const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(now).split('-').map(Number);
  return { y, m, d };
}
export const isAdvent = (day: Day) => day.m === 12 && day.d <= 26;

// A reminder goes out 21 to 19 (or 7 to 5) days before its day (mail_reminders_take). Is any of those days a Christmas day?
export function remindsChristmas(day: Day, weeks: number): boolean {
  for (let ahead = weeks * 7 - 2; ahead <= weeks * 7; ahead += 1) {
    const at = new Date(Date.UTC(day.y, day.m - 1, day.d + ahead));
    if (at.getUTCMonth() === 11 && at.getUTCDate() >= 24 && at.getUTCDate() <= 26) return true;
  }
  return false;
}

const signed = (day: Day) => (isAdvent(day) ? 'Mit festlichen Grüßen, deine Wunschliste' : 'Mit herzlichen Grüßen, deine Wunschliste');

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

function mail(to: string, subject: string, day: Day, d: Design): Mail {
  const design = { ...d, xmas: isAdvent(day) };
  return { to, subject, text: plain(design), html: renderHtml(design) };
}

export function codeMail(to: string, code: string, day = berlinDay()): Mail {
  return mail(to, `Dein Code für die Wunschliste: ${code}`, day, {
    preheader: `Dein Bestätigungscode: ${code}. Er ist 15 Minuten gültig.`,
    icon: '🔑',
    heading: 'Bitte bestätige deine Adresse',
    lines: ['Damit unsere Nachrichten dich zuverlässig erreichen, bitten wir dich, deine Adresse kurz zu bestätigen. Gib dazu bitte den folgenden Code in der Wunschliste ein.'],
    code,
    closing: 'Der Code ist 15 Minuten gültig. Danach kannst du in der App jederzeit einen neuen anfordern.',
    small: ['Du hast keinen Code angefordert? Dann kannst du diese Mail unbeachtet lassen.', AUTOMATIC],
  });
}

export function inviteMail(to: string, link: string, day = berlinDay()): Mail {
  return mail(to, 'Einladung zur Wunschliste', day, {
    preheader: 'Für dich ist ein Platz an der gemeinsamen Wunschliste deiner Familie reserviert.',
    icon: '✉️',
    heading: 'Einladung zur Wunschliste',
    lines: [
      'Jemand aus deiner Familie hat für dich einen Platz an der gemeinsamen Wunschliste reserviert. Wir freuen uns, dich herzlich dazu einzuladen.',
      'Dort hält jeder seine Wünsche fest. Wer etwas schenken möchte, reserviert es im Stillen, und jede Überraschung bleibt eine Überraschung.',
      'Um deinen Platz einzunehmen, öffne bitte den Link und trage deinen Namen ein. Sobald dich jemand aus der Gruppe bestätigt hat, bist du dabei.',
    ],
    button: { label: 'Platz einnehmen', url: link },
    closing: signed(day),
    small: ['Du weißt nicht, von wem diese Einladung kommt? Dann kannst du sie unbeachtet lassen, es geschieht nichts.', AUTOMATIC],
  });
}

export function announceMail(to: string, day = berlinDay()): Mail {
  return mail(to, 'Ein neuer Termin in deiner Gruppe', day, {
    preheader: 'In deiner Gruppe wurde ein neuer Termin eingetragen.',
    icon: '📅',
    heading: 'Ein neuer Termin steht an',
    lines: [
      'In deiner Gruppe wurde ein neuer Termin eingetragen.',
      'Anlass und Datum findest du in der Wunschliste. Damit keine Überraschung verraten wird, nennt diese Mail bewusst keine Einzelheiten. Gern kannst du schon jetzt einen Blick in die Listen werfen.',
    ],
    button: { label: 'Zur Wunschliste', url: APP_URL },
    closing: signed(day),
    small: [AUTOMATIC, UNSUBSCRIBE],
  });
}

export function remindMail(to: string, weeks: number, day = berlinDay()): Mail {
  const soon = weeks === 1;
  const small = [AUTOMATIC, UNSUBSCRIBE];
  const button = { label: 'Zur Wunschliste', url: APP_URL };
  if (remindsChristmas(day, weeks)) {
    return mail(to, soon ? 'In einer Woche ist Weihnachten' : 'In drei Wochen ist Weihnachten', day, {
      preheader: soon ? 'Eine weihnachtliche Erinnerung: Das Fest ist nah.' : 'Eine weihnachtliche Erinnerung aus deiner Gruppe.',
      icon: soon ? '🌟' : '🎄',
      heading: soon ? 'In einer Woche ist Weihnachten' : 'In drei Wochen ist Weihnachten',
      lines: soon
        ? ['Wir möchten dich daran erinnern, dass in einer Woche Weihnachten ist.',
          'Falls dir noch ein Geschenk fehlt, ist jetzt ein guter Zeitpunkt für einen Blick in die Wunschliste, damit zum Fest alles bereitliegt.']
        : ['Wir möchten dich daran erinnern, dass in drei Wochen Weihnachten ist.',
          'Jetzt ist eine schöne Zeit, in Ruhe nach dem passenden Geschenk zu suchen. Was sich die anderen wünschen, findest du in der Wunschliste.'],
      button,
      closing: soon ? 'Frohe Festtage wünscht dir deine Wunschliste' : 'Eine besinnliche Adventszeit wünscht dir deine Wunschliste',
      small,
    });
  }
  return mail(to, soon ? 'Nur noch eine Woche' : 'Noch drei Wochen', day, {
    preheader: soon ? 'Eine Erinnerung: Der Termin in deiner Gruppe ist in einer Woche.' : 'Eine Erinnerung an den nächsten Termin in deiner Gruppe.',
    icon: soon ? '🎁' : '⏳',
    heading: soon ? 'In einer Woche ist es so weit' : 'In drei Wochen ist es so weit',
    lines: soon
      ? ['Wir möchten dich daran erinnern, dass der Termin in deiner Gruppe in einer Woche ansteht.',
        'Falls du noch ein Geschenk suchst, ist jetzt ein guter Zeitpunkt für einen Blick in die Wunschliste.']
      : ['Wir möchten dich daran erinnern, dass in deiner Gruppe in drei Wochen ein Termin ansteht.',
        'So bleibt genügend Zeit, in Ruhe ein passendes Geschenk zu wählen. Was sich die anderen wünschen, findest du in der Wunschliste.'],
    button,
    closing: signed(day),
    small,
  });
}
