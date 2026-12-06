// What the mails say. Formal and warm, like an invitation card, but on purpose without content: no wish, no chat,
// no name of an event or of a person, only that there is something to look at and the link to the app.
// Each mail comes as plain text and designed (html.ts). From 1 to 26 December (Berlin time) every mail wears the Christmas
// look, like the app. A reminder whose day falls on 24 to 26 December gets its own Christmas words. That says no more than
// the date the reminder already gives away. The words come from words.ts, in the language the person reads (German if unknown).
import type { Mail } from './smtp.ts';
import { type Design, renderHtml } from './html.ts';
import { type Lang, WORDS } from './words.ts';

export const APP_URL = 'https://vitusalix.github.io/wunschliste/';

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

export function mail(to: string, subject: string, day: Day, lang: Lang, d: Design): Mail {
  const design = { ...d, xmas: isAdvent(day), lang };
  return { to, subject, text: plain(design), html: renderHtml(design) };
}

export function codeMail(to: string, code: string, day = berlinDay(), lang: Lang = 'de'): Mail {
  const w = WORDS[lang];
  return mail(to, w.code.subject(code), day, lang, {
    preheader: w.code.preheader(code),
    icon: '🔑',
    heading: w.code.heading,
    lines: [w.code.line],
    code,
    closing: w.code.closing,
    small: [w.code.notMine, w.automatic],
  });
}

export function inviteMail(to: string, link: string, day = berlinDay(), lang: Lang = 'de'): Mail {
  const w = WORDS[lang];
  return mail(to, w.invite.subject, day, lang, {
    preheader: w.invite.preheader,
    icon: '✉️',
    heading: w.invite.heading,
    lines: w.invite.lines,
    button: { label: w.invite.button, url: link },
    closing: w.signed(isAdvent(day)),
    small: [w.invite.unknown, w.automatic],
  });
}

export function announceMail(to: string, day = berlinDay(), lang: Lang = 'de'): Mail {
  const w = WORDS[lang];
  return mail(to, w.announce.subject, day, lang, {
    preheader: w.announce.preheader,
    icon: '📅',
    heading: w.announce.heading,
    lines: w.announce.lines,
    button: { label: w.toApp, url: APP_URL },
    closing: w.signed(isAdvent(day)),
    small: [w.automatic, w.unsubscribe],
  });
}

export function remindMail(to: string, weeks: number, day = berlinDay(), lang: Lang = 'de'): Mail {
  const w = WORDS[lang];
  const soon = weeks === 1;
  const small = [w.automatic, w.unsubscribe];
  const button = { label: w.toApp, url: APP_URL };
  if (remindsChristmas(day, weeks)) {
    const x = w.christmas(soon);
    return mail(to, x.subject, day, lang, {
      preheader: x.preheader, icon: soon ? '🌟' : '🎄', heading: x.subject, lines: x.lines, button, closing: x.closing, small,
    });
  }
  const r = w.remind(soon);
  return mail(to, r.subject, day, lang, {
    preheader: r.preheader, icon: soon ? '🎁' : '⏳', heading: r.heading, lines: r.lines, button, closing: w.signed(isAdvent(day)), small,
  });
}
