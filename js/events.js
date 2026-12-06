// Events that come back every year (birthday, Christmas). The same rules as public.event_next in 014_mail.sql:
// 29 February falls on the 28th in other years, and before its first year an event does not happen.
import { t, lang, locale } from './i18n.js';

// Dates here are plain "YYYY-MM-DD" strings in local time, never Date objects with a time of day.

const pad = (n) => String(n).padStart(2, '0');
const isLeap = (y) => y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
const lastDay = (y, m) => [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];

export const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
export const todayIso = (now = new Date()) => iso(now.getFullYear(), now.getMonth() + 1, now.getDate());

export function onYear(day, month, year) {
  return iso(year, month, Math.min(day, lastDay(year, month)));
}

// The next time it happens, from `after` on (that day included).
export function eventNext(day, month, firstYear, after) {
  const y = Math.max(Number(after.slice(0, 4)), firstYear || 0);
  const date = onYear(day, month, y);
  return date >= after ? date : onYear(day, month, y + 1);
}

export function daysBetween(from, to) {
  const ms = (s) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
  return Math.round((ms(to) - ms(from)) / 86400000);
}

// Whether day, month and year make a date the database takes (29.2. only in leap years, if a year is given).
export function validDate(day, month, year) {
  if (!Number.isInteger(day) || !Number.isInteger(month) || month < 1 || month > 12) return false;
  if (year != null && (!Number.isInteger(year) || year < 1900 || year > 2200)) return false;
  return day >= 1 && day <= lastDay(year ?? 2000, month);
}

// "24.12." in German, "24 Dec" in English. 2000 is a leap year, so 29 February works.
const shortDate = (day, month) => (lang() === 'de' ? `${pad(day)}.${pad(month)}.`
  : new Date(Date.UTC(2000, month - 1, day)).toLocaleDateString(locale(), { day: 'numeric', month: 'short', timeZone: 'UTC' }));

// Everything the screens show about an event, as of `today`.
export function describe(event, today) {
  const next = eventNext(event.day, event.month, event.year, today);
  const days = daysBetween(today, next);
  const when = days === 0 ? t('heute') : days === 1 ? t('morgen') : t('in {n} Tagen', { n: days });
  const turns = event.year && event.person_id ? Number(next.slice(0, 4)) - event.year : null;
  return { next, days, when, date: shortDate(event.day, event.month), turns: turns > 0 ? turns : null };
}

// Soonest first; same day by title.
export function sortEvents(events, today) {
  return [...events]
    .map((e) => ({ e, next: eventNext(e.day, e.month, e.year, today) }))
    .sort((a, b) => a.next.localeCompare(b.next) || a.e.title.localeCompare(b.e.title, 'de'))
    .map((x) => x.e);
}

// "24.12." or "24.12.1990" or "24 12" into numbers; null when it is no date.
export function parseDate(text) {
  const m = String(text || '').trim().match(/^(\d{1,2})[.\s/-]+(\d{1,2})\.?(?:[.\s/-]+(\d{4}))?$/);
  if (!m) return null;
  const [day, month, year] = [Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : null];
  return validDate(day, month, year) ? { day, month, year } : null;
}
