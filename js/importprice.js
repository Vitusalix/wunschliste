// Finds the price in one line of an imported list: "Kamera ca. 1.299,90 €" -> { price: "1.299,90 €", rest: "Kamera" }.
// Words that belong to the price stay with it ("ab 20 €", "20-30 €"). No look-behind: older iPhones cannot read it.
import { formatPrice } from './price.js';

// 1.299,90 | 1299.90 | 1'299 | 39,- | 1 299,90 (only with the narrow or protected spaces Word and Docs use)
const NUM = '(?:\\d{1,3}(?:[\\u00a0\\u202f\\u2009]\\d{3})+(?:,\\d{1,2})?|\\d+(?:[.,\']\\d+)*(?:,[-–]+)?)';
const AFTER = '(?:€|(?:us-?)?\\$|(?:euros?|eur|usd|(?:us-?)?dollar)(?![\\p{L}\\d]))';
const BEFORE = '(?:€|(?:us-?)?\\$|(?:eur|usd)(?![\\p{L}]))';
const AMOUNT = new RegExp(`${NUM}\\s*${AFTER}|${BEFORE}\\s*${NUM}(?![\\d.,]*\\d)`, 'iu');
// "20-30 €": the first number stands right before; with spaces it needs "bis", else it may be a model number.
const RANGE_START = new RegExp(`(${NUM})(?:-|–|\\s*bis\\s*)$`, 'iu');
// "20 € - 30 €": the second amount follows.
const RANGE_END = new RegExp(`^\\s*(?:-|–|bis)\\s*(?:${NUM}\\s*${AFTER}|${BEFORE}\\s*${NUM})`, 'iu');
const PREFIX = /(^|[^\p{L}])((?:ca|circa|etwa|ungefähr|rund|ab|bis zu|bis|max|maximal|höchstens|unter|über|approx|about|around|up to|under|over|from)\.?|~)\s*$/iu;

const plain = (text) => Number(text.replace(/[^\d]/g, ''));

// What is left of a line becomes the name: no double spaces, no loose signs at the ends or before a comma.
export function tidyTitle(text) {
  return text.replace(/\s+/g, ' ').replace(/ ([,;.!?])/g, '$1').replace(/^[\s:;,–—-]+|[\s:;,–—-]+$/g, '').trim();
}

export function extractPrice(line) {
  const match = AMOUNT.exec(line);
  if (!match) return { price: null, rest: line };
  let start = match.index;
  let end = start + match[0].length;

  const range = RANGE_START.exec(line.slice(0, start));
  if (range && plain(range[1]) < plain(match[0])) start -= range[0].length;
  const second = RANGE_END.exec(line.slice(end));
  if (second) end += second[0].length;
  const prefix = PREFIX.exec(line.slice(0, start));
  if (prefix) start -= prefix[0].length - prefix[1].length;

  const found = line.slice(start, end).replace(/(\d)[   ](?=\d{3})/g, '$1').replace(/\s+/g, ' ').trim();
  const price = formatPrice(found) || found;
  if (price.length > 30) return { price: null, rest: line }; // the database keeps at most 30 characters
  const rest = `${line.slice(0, start)} ${line.slice(end)}`.replace(/\(\s*\)|\[\s*\]/g, ' ');
  return { price, rest };
}
