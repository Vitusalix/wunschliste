// The two mails for the admins only (021): "new feedback" right away, and once a day the errors of the app, only if there
// were any. Feedback mails name only its kind, never the text: that is read in the app ("Verwaltung"), so nothing a person
// wrote lies in a mailbox. Error lines carry no content either: kind, place in the code, cleaned message, version, how often.
import type { Mail } from './smtp.ts';
import { APP_URL, type Day, berlinDay, mail } from './texts.ts';
import type { Lang } from './words.ts';

export const ADMIN_URL = `${APP_URL}#/admin`;
export type FeedbackKind = 'bug' | 'annoy' | 'idea';
export interface ErrorLine { kind: string; place: string; message: string; app_version: string | null; new_count: number; devices: number }

const KINDS: Record<Lang, Record<FeedbackKind, string>> = {
  de: { bug: 'Fehler', annoy: 'Stört mich', idea: 'Wunsch oder Idee' },
  en: { bug: 'Bug', annoy: 'Annoys me', idea: 'Wish or idea' },
};

const WORDS = {
  de: {
    feedback: (kind: string) => ({
      subject: `Neue Rückmeldung: ${kind}`,
      preheader: 'In der Wunschliste wartet eine neue Rückmeldung auf dich.',
      heading: 'Eine neue Rückmeldung',
      lines: [`Jemand hat eine Rückmeldung geschickt, Art: ${kind}.`,
        'Den Text liest du in der App unter „Verwaltung“. Dort kannst du auch den Status setzen und kurz antworten.'],
    }),
    errors: (n: number) => ({
      subject: n === 1 ? 'Wunschliste: 1 Fehler seit gestern' : `Wunschliste: ${n} Fehler seit gestern`,
      preheader: 'Die Fehler, die die App seit der letzten Mail von selbst gemeldet hat.',
      heading: 'Fehler seit gestern',
      intro: 'Diese Fehler hat die App von selbst gemeldet, ohne Inhalte. Gleiche Fehler sind zusammengefasst.',
      more: (rest: number) => `… und ${rest} weitere. Alle stehen in der App unter „Verwaltung“.`,
      devices: (d: number) => (d === 1 ? '1 Gerät' : `${d} Geräte`),
    }),
    button: 'Zur Verwaltung',
    small: 'Diese Mail bekommen nur Admins mit bestätigter Adresse.',
  },
  en: {
    feedback: (kind: string) => ({
      subject: `New feedback: ${kind}`,
      preheader: 'New feedback is waiting for you in Wunschliste.',
      heading: 'New feedback',
      lines: [`Someone has sent feedback, kind: ${kind}.`,
        'You can read it in the app under ‘Verwaltung’ (admin). There you can also set its status and reply briefly.'],
    }),
    errors: (n: number) => ({
      subject: n === 1 ? 'Wunschliste: 1 error since yesterday' : `Wunschliste: ${n} errors since yesterday`,
      preheader: 'The errors the app has reported by itself since the last mail.',
      heading: 'Errors since yesterday',
      intro: 'The app reported these errors by itself, without any content. Identical errors are grouped.',
      more: (rest: number) => `… and ${rest} more. All of them are in the app under ‘Verwaltung’ (admin).`,
      devices: (d: number) => (d === 1 ? '1 device' : `${d} devices`),
    }),
    button: 'Open admin',
    small: 'Only admins with a confirmed address get this mail.',
  },
};

export function feedbackMail(to: string, kind: string, day: Day = berlinDay(), lang: Lang = 'de'): Mail {
  const w = WORDS[lang];
  const name = KINDS[lang][kind as FeedbackKind] ?? KINDS[lang].bug;
  const f = w.feedback(name);
  return mail(to, f.subject, day, lang, {
    preheader: f.preheader, icon: kind === 'idea' ? '💡' : kind === 'annoy' ? '😕' : '🐞', heading: f.heading, lines: f.lines,
    button: { label: w.button, url: ADMIN_URL }, small: [w.small],
  });
}

// One line per error, the most frequent first; at most 10, the rest only counted.
export function errorsMail(to: string, errors: ErrorLine[], day: Day = berlinDay(), lang: Lang = 'de'): Mail {
  const w = WORDS[lang];
  const total = errors.reduce((sum, e) => sum + e.new_count, 0);
  const e = w.errors(total);
  const shown = errors.slice(0, 10).map((x) =>
    `${x.new_count}× ${x.place}: ${x.message || x.kind} (${x.app_version ?? '?'}, ${e.devices(x.devices)})`);
  const lines = [e.intro, ...shown, ...(errors.length > 10 ? [e.more(errors.length - 10)] : [])];
  return mail(to, e.subject, day, lang, {
    preheader: e.preheader, icon: '🛠️', heading: e.heading, lines, button: { label: w.button, url: ADMIN_URL }, small: [w.small],
  });
}
