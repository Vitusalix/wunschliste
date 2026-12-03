// What the mails say. On purpose almost nothing: no wish, no chat, no name of an event or of a person,
// only that there is something to look at and the link to the app.
import type { Mail } from './smtp.ts';

export const APP_URL = 'https://vitusalix.github.io/wunschliste/';
const FOOTER = '\n\nDiese Mail kommt automatisch von der Wunschliste. Deine Adresse kannst du in der App unter "Termine" jederzeit löschen.';

// The group code as the app writes it: 16 letters and digits in groups of four.
export function groupLink(code: string): string | null {
  const bare = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (bare.length !== 16) return null;
  return `${APP_URL}#g=${bare.replace(/(.{4})(?=.)/g, '$1-')}`;
}

export function codeMail(to: string, code: string): Mail {
  return {
    to,
    subject: `Dein Code für die Wunschliste: ${code}`,
    text: `Dein Bestätigungscode: ${code}\n\nTipp ihn in der App ein. Er gilt 15 Minuten.\n\n` +
      'Du hast keinen Code angefordert? Dann musst du nichts tun.',
  };
}

export function inviteMail(to: string, link: string): Mail {
  return {
    to,
    subject: 'Einladung zur Wunschliste',
    text: `Du bist zur Wunschliste eingeladen.\n\nÖffne diesen Link und gib deinen Namen ein:\n${link}\n\n` +
      'Danach bestätigt dich jemand aus der Gruppe. Du kennst die Absender nicht? Dann lösch die Mail einfach.',
  };
}

export function announceMail(to: string): Mail {
  return {
    to,
    subject: 'Neues in der Wunschliste',
    text: `In deiner Gruppe gibt es ein neues Ereignis. Schau in die App:\n${APP_URL}${FOOTER}`,
  };
}

export function remindMail(to: string, weeks: number): Mail {
  const when = weeks === 1 ? 'in einer Woche' : `in ${weeks === 3 ? 'drei' : weeks} Wochen`;
  return {
    to,
    subject: 'Erinnerung aus der Wunschliste',
    text: `In deiner Gruppe steht ${when} ein Ereignis an. Schau in die App:\n${APP_URL}${FOOTER}`,
  };
}
