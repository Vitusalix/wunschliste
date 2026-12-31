// The words of a push notice, in the language its reader chose (persons.lang, 018). Never the text of a message or note.
export type Lang = 'de' | 'en';
export type Notice = { title: string; body: string };

export const langOf = (value: unknown): Lang => (value === 'en' ? 'en' : 'de');

// A new chat message about a list. circleName only for readers who have more than one chat about that owner.
// voice: the message carries a recording (030); the notice says so, never more.
export function chatNotice(lang: Lang, owner: string | undefined, author: string | undefined, circleName = '',
  voice = false): Notice {
  const someone = lang === 'en' ? 'Someone' : 'Jemand';
  const about = lang === 'en' ? `Chat about ${owner ?? someone}` : `Chat zu ${owner ?? someone}`;
  const who = author ?? someone;
  const body = voice
    ? (lang === 'en' ? `${who} sent a voice message.` : `${who} hat eine Sprachnachricht geschickt.`)
    : (lang === 'en' ? `${who} wrote.` : `${who} hat geschrieben.`);
  return { title: circleName ? `${about} (${circleName})` : about, body };
}

// A new message in a chat of two (031). voice: it carries a recording. Never more than that.
// self: an admin's test chat with themselves (032), so the notice says it is a test.
export function dmNotice(lang: Lang, author: string | undefined, voice = false, self = false): Notice {
  const who = author ?? (lang === 'en' ? 'Someone' : 'Jemand');
  const title = self ? (lang === 'en' ? 'Test message' : 'Testnachricht')
    : (lang === 'en' ? `Message from ${who}` : `Nachricht von ${who}`);
  const body = voice
    ? (lang === 'en' ? `${who} sent you a voice message.` : `${who} hat dir eine Sprachnachricht geschickt.`)
    : (lang === 'en' ? `${who} sent you a message.` : `${who} hat dir geschrieben.`);
  return { title, body };
}

// New feedback for the admins (028): only its kind, as in the mail (021), never what was written.
const KINDS: Record<Lang, Record<string, string>> = {
  de: { bug: 'Fehler', annoy: 'Stört mich', idea: 'Wunsch oder Idee' },
  en: { bug: 'Bug', annoy: 'Annoys me', idea: 'Wish or idea' },
};

export function feedbackNotice(lang: Lang, kind: string | undefined): Notice {
  const name = kind && Object.hasOwn(KINDS[lang], kind) ? KINDS[lang][kind] : undefined;
  if (lang === 'en') return { title: name ? `New feedback: ${name}` : 'New feedback', body: 'Tap to read it under admin.' };
  return { title: name ? `Neue Rückmeldung: ${name}` : 'Neue Rückmeldung', body: 'Tippe, um sie in der Verwaltung zu lesen.' };
}

// A new note from an admin (026).
export function newsNotice(lang: Lang, author: string | undefined): Notice {
  if (lang === 'en') return { title: author ? `News from ${author}` : 'News', body: 'Tap to read it.' };
  return { title: author ? `Neuigkeit von ${author}` : 'Neuigkeit', body: 'Tippe, um sie zu lesen.' };
}
