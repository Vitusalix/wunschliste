// The words of a push notice, in the language its reader chose (persons.lang, 018). Never the text of a message or note.
export type Lang = 'de' | 'en';
export type Notice = { title: string; body: string };

export const langOf = (value: unknown): Lang => (value === 'en' ? 'en' : 'de');

// A new chat message about a list. circleName only for readers who have more than one chat about that owner.
export function chatNotice(lang: Lang, owner: string | undefined, author: string | undefined, circleName = ''): Notice {
  const someone = lang === 'en' ? 'Someone' : 'Jemand';
  const about = lang === 'en' ? `Chat about ${owner ?? someone}` : `Chat zu ${owner ?? someone}`;
  return {
    title: circleName ? `${about} (${circleName})` : about,
    body: lang === 'en' ? `${author ?? someone} wrote.` : `${author ?? someone} hat geschrieben.`,
  };
}

// A new note from an admin (026).
export function newsNotice(lang: Lang, author: string | undefined): Notice {
  if (lang === 'en') return { title: author ? `News from ${author}` : 'News', body: 'Tap to read it.' };
  return { title: author ? `Neuigkeit von ${author}` : 'Neuigkeit', body: 'Tippe, um sie zu lesen.' };
}
