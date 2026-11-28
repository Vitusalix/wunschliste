// Prices typed by hand become tidy amounts: "100000000000" -> "100.000.000.000 €", "12.5" -> "12,50 €", "25$" -> "25 $".
// A typed $ or € (or "Dollar"/"Euro") wins over the chosen currency. Ranges like "20-30 €" stay as typed.

export function detectCurrency(text) {
  if (/\$|usd|dollar/i.test(text)) return 'USD';
  if (/€|eur/i.test(text)) return 'EUR';
  return null;
}

// Returns the formatted amount, or null when the text has no single clear number (then keep what was typed).
export function formatPrice(raw, fallback = 'EUR') {
  const text = String(raw || '').trim();
  if ((text.match(/\d[\d.,']*/g) || []).length !== 1) return null;
  const match = text.match(/\d[\d.,']*/);
  const num = match[0].replace(/'/g, '').replace(/[.,]+$/, '');
  const sep = Math.max(num.lastIndexOf(','), num.lastIndexOf('.'));
  const decimals = sep >= 0 ? num.length - sep - 1 : 0;
  const value = sep >= 0 && decimals > 0 && decimals <= 2
    ? Number(`${num.slice(0, sep).replace(/[.,]/g, '')}.${num.slice(sep + 1)}`)
    : Number(num.replace(/[.,]/g, ''));
  if (!Number.isFinite(value)) return null;
  const digits = Number.isInteger(value) ? 0 : 2;
  const currency = detectCurrency(text) || fallback;
  return new Intl.NumberFormat('de-DE', {
    style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits,
  }).format(value);
}
