// Drawings for the install help. Simple on purpose: gray is the phone, the one bright thing is what to tap.
// Colors come from css/install.css, width and height are only for a cached older page without that file.
import { t } from '../i18n.js';

const ICON = 'icons/icon-192.png';

function art(height, body) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 320 ${height}`);
  svg.setAttribute('width', '320');
  svg.setAttribute('height', String(height));
  svg.setAttribute('class', 'art');
  svg.setAttribute('aria-hidden', 'true'); // the sentence next to it says the same
  svg.innerHTML = body;
  return svg;
}

const line = (x, y, width) => `<rect class="a-line" x="${x}" y="${y}" width="${width}" height="10" rx="5"/>`;
const phoneTop = (h) => `<path class="a-phone" d="M36 ${h}V26a20 20 0 0 1 20-20H264a20 20 0 0 1 20 20V${h}"/>`;
const phoneBottom = (h) => `<path class="a-phone" d="M36 0V${h - 26}a20 20 0 0 0 20 20H264a20 20 0 0 0 20-20V0"/>`;
const bar = (y, width = 160) => `<rect class="a-bar" x="52" y="${y}" width="${width}" height="34" rx="17"/>`
  + `<text class="a-soft" x="68" y="${y + 22}">Wunschliste</text>`;
const ring = (x, y, r) => `<circle class="a-ring" cx="${x}" cy="${y}" r="${r}"/>`;
const dots = (x, y) => [-9, 0, 9].map((d) => `<circle class="a-ink" cx="${x}" cy="${y + d}" r="3.4"/>`).join('');
const lines3 = (x, y) => [-7, 0, 7].map((d) => `<rect class="a-ink" x="${x - 11}" y="${y + d - 1.5}" width="22" height="3" rx="1.5"/>`).join('');
const shareSign = (x, y) => `<g transform="translate(${x} ${y})"><path class="a-stroke" d="M-5-4h-5v17h20V-4H5M0 4V-15M-6-9l6-6 6 6"/></g>`;
const icon = (id, x, y, size, radius) => `<clipPath id="${id}"><rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${radius}"/></clipPath>`
  + `<image href="${ICON}" x="${x}" y="${y}" width="${size}" height="${size}" clip-path="url(#${id})"/>`;

// The sign that opens the menu: three dots or three lines, at the top or at the bottom of the screen.
export function drawMenu({ bottom = false, lines = false } = {}) {
  const sign = lines ? lines3 : dots;
  return bottom
    ? art(130, `${phoneBottom(130)}${line(56, 14, 150)}${line(56, 36, 190)}${bar(72)}${sign(252, 89)}${ring(252, 89, 24)}`)
    : art(130, `${phoneTop(130)}${bar(30)}${sign(252, 47)}${ring(252, 47, 24)}${line(56, 88, 190)}${line(56, 110, 150)}`);
}

// One line of a menu, the others stay gray.
export function drawRow(label, sign = '') {
  const mark = {
    plus: '<path class="a-stroke" d="M62 66h22v22H62zM73 71v12M67 77h12"/>',
    phone: '<path class="a-stroke" d="M65 63h16v28H65zM73 69v11M68 76l5 5 5-5"/>',
    out: '<path class="a-stroke" d="M73 67h-9v20h20v-9M77 64h9v9M86 64L72 78"/>',
  }[sign] || '';
  return art(154, '<rect class="a-phone" x="36" y="6" width="248" height="142" rx="16"/>'
    + `${line(60, 28, 150)}<rect class="a-hot" x="44" y="52" width="232" height="50" rx="10"/>${mark}`
    + `<text class="a-text a-row" x="${mark ? 96 : 60}" y="83">${t(label)}</text>${line(60, 120, 110)}`);
}

// The browser asks once more.
export function drawDialog(button, other) {
  return art(168, '<rect class="a-phone" x="36" y="6" width="248" height="156" rx="16"/>'
    + `${icon('art-dialog', 56, 26, 52, 12)}<text class="a-text" x="122" y="49">Wunschliste</text>${line(122, 62, 110)}`
    + `<text class="a-soft" x="62" y="129">${t(other)}</text>`
    + `<rect class="a-hot" x="152" y="98" width="120" height="50" rx="25"/><text class="a-text a-mid" x="212" y="129">${t(button)}</text>`);
}

// The icon among the other apps.
export function drawHome() {
  const apps = [];
  for (const y of [22, 108]) {
    for (const x of [58, 112, 166, 220]) {
      if (!(y === 108 && x === 166)) apps.push(`<rect class="a-line" x="${x + 2}" y="${y}" width="38" height="38" rx="19"/>`);
    }
  }
  return art(190, `${phoneTop(190)}${apps.join('')}${icon('art-home', 163, 102, 48, 24)}`
    + `${ring(187, 126, 31)}<text class="a-text a-mid" x="187" y="180">Wunschliste</text>`);
}

export function drawShare() {
  return art(130, `${phoneBottom(130)}${line(56, 14, 150)}${line(56, 36, 190)}`
    + `<rect class="a-bar" x="52" y="66" width="216" height="46" rx="23"/>${line(70, 84, 40)}${line(212, 84, 40)}`
    + `${shareSign(160, 89)}${ring(160, 88, 27)}`);
}

export function drawAdd() {
  return art(120, '<path class="a-phone" d="M36 120V26a20 20 0 0 1 20-20H264a20 20 0 0 1 20 20V120"/>'
    + `<text class="a-soft" x="52" y="44">${t('Abbrechen')}</text>`
    + `<rect class="a-hot" x="160" y="18" width="114" height="42" rx="21"/><text class="a-text a-mid" x="217" y="45">${t('Hinzufügen')}</text>`
    + `${icon('art-add', 56, 74, 38, 9)}<text class="a-text" x="108" y="99">Wunschliste</text>`);
}

// The message with the personal link. Never a real link in a drawing.
export function drawMessage(action) {
  return art(140, `<rect class="a-phone" x="36" y="6" width="248" height="78" rx="16"/>${line(56, 24, 170)}`
    + `<rect class="a-hot" x="48" y="44" width="160" height="32" rx="8"/><text class="a-text a-link" x="60" y="66">${t('dein Link')}</text>`
    + `<rect class="a-bar" x="150" y="94" width="134" height="40" rx="10"/><text class="a-text a-mid" x="217" y="120">${t(action)}</text>`);
}

// The sign-in page of the wish list, named like its field in gate.js. Never a drawing of an address bar (see installsteps.js).
export function drawField(action) {
  return art(170, `${phoneTop(170)}<text class="a-text a-row" x="56" y="44">${t('Dein Link oder Code')}</text>`
    + '<rect class="a-hot" x="52" y="56" width="216" height="44" rx="10"/>'
    + `<rect class="a-bar" x="70" y="112" width="120" height="40" rx="10"/><text class="a-text a-mid" x="130" y="138">${t(action)}</text>`);
}
