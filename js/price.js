// Prices typed by hand become tidy amounts: "100000000000" -> "100.000.000.000 €", "12.5" -> "12,50 €", "25$" -> "25 $".
// A typed $ or € (or "Dollar"/"Euro") wins over the chosen currency. Ranges like "20-30 €" stay as typed.
// The amount is written the way the reader writes amounts: "12,50 €" in German, "€12.50" in English (js/i18n.js).
import { t, lang, locale } from './i18n.js';

export function detectCurrency(text) {
  if (/\$|usd|dollar/i.test(text)) return 'USD';
  if (/€|eur/i.test(text)) return 'EUR';
  return null;
}

// "25 €" -> "25": used when the currency switch is tapped, so the old sign does not win over the new choice.
export function stripCurrency(text) {
  return String(text || '').replace(/€|(?:us-?)?\$|(?:euros?|eur|usd|(?:us-?)?dollar)(?![a-zäöüß])/gi, ' ').replace(/\s+/g, ' ').trim();
}

// How a saved price is shown: "ca. 25 €", but "ab 20 €" and "max. 50 €" already say how exact they are.
// Who reads English gets an amount with its currency the English way ("12,50 €" -> "€12.50"); German stays as saved.
export function shownPrice(price) {
  if (/^\s*(?:\p{L}|~)/u.test(price) && !/^\s*(?:eur|usd|us\$)/i.test(price)) return price;
  return t('ca. {price}', { price: (lang() === 'en' && detectCurrency(price) && formatPrice(price)) || price });
}

// Returns the formatted amount, or null when there is anything besides one number, a currency and "ca."
// (then keep what was typed: "ab 20 €", "5 € pro Stück" and "20-30 €" must not lose words).
export function formatPrice(raw, fallback = 'EUR') {
  const text = String(raw || '').trim();
  const bare = stripCurrency(text).replace(/^(?:ca\.?|circa|etwa|ungefähr|approx\.?|about|around|~)\s*/i, '').replace(/,[-–]+$/, '');
  if (!/^\d[\d.,']*$/.test(bare)) return null;
  const num = bare.replace(/'/g, '').replace(/[.,]+$/, '');
  const sep = Math.max(num.lastIndexOf(','), num.lastIndexOf('.'));
  const decimals = sep >= 0 ? num.length - sep - 1 : 0;
  const value = sep >= 0 && decimals > 0 && decimals <= 2
    ? Number(`${num.slice(0, sep).replace(/[.,]/g, '')}.${num.slice(sep + 1)}`)
    : Number(num.replace(/[.,]/g, ''));
  if (!Number.isFinite(value)) return null;
  const digits = Number.isInteger(value) ? 0 : 2;
  const currency = detectCurrency(text) || fallback;
  return new Intl.NumberFormat(locale(), {
    style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits,
  }).format(value);
}
