// The parts of a present: a ribbon, a bow and the tag "Von dir" (looks in css/gift.css). Only decoration, so screen
// readers skip them; what they mean is always written next to them ("Du besorgst das", "… besorgt das").
import { h } from './ui.js';
import { t } from './i18n.js';

const SVG = 'http://www.w3.org/2000/svg';

function shape(tag, attrs) {
  const el = document.createElementNS(SVG, tag);
  Object.entries(attrs).forEach(([key, value]) => el.setAttribute(key, value));
  return el;
}

// Two loops, two short tails and a knot; the colors come from --ribbon and --knot.
export function bow(extra = '') {
  const svg = shape('svg', { class: `bow ${extra}`.trim(), viewBox: '0 0 40 26', 'aria-hidden': 'true', focusable: 'false' });
  svg.append(
    shape('path', { class: 'bow-tail', d: 'M18 15l-5 10M22 15l5 10' }),
    shape('path', { class: 'bow-loop', d: 'M20 13C14 2 4 2 4 9s10 6 16 4zM20 13c6-11 16-11 16-4s-10 6-16 4z' }),
    shape('circle', { class: 'bow-knot', cx: '20', cy: '13', r: '3.5' }));
  return svg;
}

export const ribbon = () => h('span', { class: 'ribbon', 'aria-hidden': 'true' });

// Ribbon and bow; with tag: true also the tag that says the present is from you.
export function wrapping({ tag = false } = {}) {
  return [ribbon(), bow(), tag ? h('span', { class: 'gift-tag', 'aria-hidden': 'true' }, h('span', { class: 'gift-tag-card' }, t('Von dir'))) : null];
}

// The wish that was just reserved here is tied up in front of your eyes (once, see markWrapped).
let fresh = null;
export function markWrapped(id) {
  fresh = id;
  setTimeout(() => { if (fresh === id) fresh = null; }, 2500);
}
export const justWrapped = (id) => fresh === id;
