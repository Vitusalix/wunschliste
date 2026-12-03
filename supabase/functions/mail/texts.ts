// What the mails say. On purpose almost nothing: no wish, no chat, no name of an event or of a person,
// only that there is something to look at and the link to the app. Each mail comes as plain text and designed (html.ts).
import type { Mail } from './smtp.ts';
import { type Design, renderHtml } from './html.ts';

export const APP_URL = 'https://vitusalix.github.io/wunschliste/';
const AUTOMATIC = 'Diese Mail kommt automatisch von der Wunschliste.';
const UNSUBSCRIBE = 'Deine Adresse kannst du in der App unter „Termine“ jederzeit löschen.';

// The group code as the app writes it: 16 letters and digits in groups of four.
export function groupLink(code: string): string | null {
  const bare = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (bare.length !== 16) return null;
  return `${APP_URL}#g=${bare.replace(/(.{4})(?=.)/g, '$1-')}`;
}

// The same content as plain text, for programs that show no HTML.
function plain(d: Design): string {
  return [
    d.heading, '',
    ...d.lines.flatMap((l) => [l, '']),
    ...(d.code ? [d.code, ''] : []),
    ...(d.button ? [`${d.button.label}: ${d.button.url}`, ''] : []),
    ...(d.small ?? []),
  ].join('\n').trim();
}

function mail(to: string, subject: string, d: Design): Mail {
  return { to, subject, text: plain(d), html: renderHtml(d) };
}

export function codeMail(to: string, code: string): Mail {
  return mail(to, `Dein Code für die Wunschliste: ${code}`, {
    preheader: `Dein Code: ${code}. Er gilt 15 Minuten.`,
    heading: 'Dein Bestätigungscode',
    lines: ['Tipp diesen Code in der App ein. Er gilt 15 Minuten.'],
    code,
    small: ['Du hast keinen Code angefordert? Dann musst du nichts tun.', AUTOMATIC],
  });
}

export function inviteMail(to: string, link: string): Mail {
  return mail(to, 'Einladung zur Wunschliste', {
    preheader: 'Öffne den Link und gib deinen Namen ein.',
    heading: 'Du bist eingeladen',
    lines: ['Jemand aus deiner Familie lädt dich zur gemeinsamen Wunschliste ein.',
      'Öffne den Link und gib deinen Namen ein. Danach bestätigt dich jemand aus der Gruppe.'],
    button: { label: 'Zur Wunschliste', url: link },
    small: ['Du kennst die Absender nicht? Dann lösch die Mail einfach.', AUTOMATIC],
  });
}

export function announceMail(to: string): Mail {
  return mail(to, 'Neues in der Wunschliste', {
    preheader: 'In deiner Gruppe gibt es ein neues Ereignis.',
    heading: 'Ein neues Ereignis',
    lines: ['In deiner Gruppe gibt es ein neues Ereignis. Was es ist, steht in der App.'],
    button: { label: 'Wunschliste öffnen', url: APP_URL },
    small: [AUTOMATIC, UNSUBSCRIBE],
  });
}

export function remindMail(to: string, weeks: number): Mail {
  const when = weeks === 1 ? 'in einer Woche' : `in ${weeks === 3 ? 'drei' : weeks} Wochen`;
  return mail(to, 'Erinnerung aus der Wunschliste', {
    preheader: `In deiner Gruppe steht ${when} ein Ereignis an.`,
    heading: weeks === 1 ? 'Nur noch eine Woche' : `Noch ${weeks === 3 ? 'drei' : weeks} Wochen`,
    lines: [`In deiner Gruppe steht ${when} ein Ereignis an. Schau in die App, was gewünscht ist.`],
    button: { label: 'Wunschliste öffnen', url: APP_URL },
    small: [AUTOMATIC, UNSUBSCRIBE],
  });
}
