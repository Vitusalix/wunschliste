// The designed version of a mail: plain HTML with inline styles and tables, no pictures and nothing loaded from elsewhere,
// so it looks the same in Gmail, Outlook and on a phone, and nobody can see whether it was opened.
// Look of the app (css/theme-edel.css, css/edel.css): fine cream paper, night-blue ink, gold hairlines and double gold lines,
// sharp corners, small spaced capitals, book faces. Light by default ("Edel"), dark where the mail program allows it ("Dunkel Edel").
// In December the mails wear the Christmas look of the app (css/theme-xmas.css): a wine-red band on top, a gold star in the
// ornament, a wine-red button. The only "picture" is one emoji in a gold frame.

export interface Design {
  preheader: string; // the grey line next to the subject in the inbox
  icon: string; // one emoji, big on top of the card
  heading: string;
  lines: string[];
  code?: string; // shown big, for the confirmation code
  button?: { label: string; url: string };
  closing?: string; // a last warm line inside the card
  small?: string[];
  xmas?: boolean; // the Christmas look
  lang?: string; // de (default) or en, for screen readers and spell checking
}

const LIGHT = {
  bg: '#f6f1e7', card: '#fffdf8', border: '#e2d6bd', ink: '#1f2a3a', muted: '#5d5a52', accent: '#7d5f28',
  gold: '#b8954f', soft: '#f3ead6', fill: '#1f2a3a', fillInk: '#fffdf8', fillFrame: '#b8954f', band: '', bandInk: '',
};
const DARK = {
  ...LIGHT,
  bg: '#141c28', card: '#1a2333', border: '#2e3a4e', ink: '#f3ecdf', muted: '#b9b0a0', accent: '#e2c784',
  gold: '#c9a45c', soft: '#243045', fill: '#c9a45c', fillInk: '#141c28', fillFrame: '#141c28',
};
const XMAS_LIGHT = { ...LIGHT, accent: '#7d1a2a', fill: '#7d1a2a', fillInk: '#fffdf8', fillFrame: '#c9a45c', band: '#6e1824', bandInk: '#fbefd9' };
const XMAS_DARK = { ...DARK, fill: '#9c2436', fillInk: '#fffdf8', fillFrame: '#e7cd8d', band: '#561320', bandInk: '#fbefd9' };

// Classic book faces that come with the computer or phone (web fonts would have to be loaded or make the mail too big):
// Garamond (Windows with Office), Palatino (Windows and Mac), Baskerville (Mac, iPhone), Georgia and the phone's serif as the last step.
const FONT = "'Palatino Linotype', Palatino, 'Book Antiqua', Baskerville, Georgia, serif";
const SERIF = "'Cormorant Garamond', 'EB Garamond', Garamond, 'Palatino Linotype', Palatino, 'Book Antiqua', Baskerville, Georgia, serif";

export const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Two gold lines with a diamond in the middle, like the ornament under the greeting in the app (a star at Christmas).
function ornament(width: number, gold: string, mark: string): string {
  const line = `<td width="${width}" valign="middle"><div class="gl" style="height:1px;line-height:1px;font-size:0;background:${gold}">&nbsp;</div></td>`;
  return `<table role="presentation" align="center" cellpadding="0" cellspacing="0"><tr>${line}
          <td valign="middle" class="gold" style="padding:0 10px;font:14px/1 ${SERIF};color:${gold}">${mark}</td>${line}</tr></table>`;
}

export function renderHtml(d: Design): string {
  const c = d.xmas ? XMAS_LIGHT : LIGHT;
  const k = d.xmas ? XMAS_DARK : DARK;
  const mark = d.xmas ? '&#10022;' : '&#9670;';
  const p = (text: string) => `<p class="ink" style="margin:0 0 14px;font:17px/1.65 ${FONT};color:${c.ink}">${escape(text)}</p>`;
  const code = d.code ? `
          <tr><td align="center" style="padding:6px 0 22px">
            <div class="code" style="display:inline-block;padding:16px 22px 16px 32px;border:3px double ${c.gold};background:${c.soft};
              font:600 34px/1 ${FONT};letter-spacing:10px;color:${c.ink}">${escape(d.code)}</div>
          </td></tr>` : '';
  // The big button of the app: a colored field, a thin gold line just inside the edge, sharp corners.
  const button = d.button ? `
          <tr><td align="center" style="padding:8px 0 24px">
            <table role="presentation" cellpadding="0" cellspacing="0"><tr>
              <td class="btnbox" style="background:${c.fill};padding:3px">
                <a class="btn" href="${escape(d.button.url)}" style="display:inline-block;padding:13px 28px;border:1px solid ${c.fillFrame};
                  font:13px/1 ${FONT};letter-spacing:2.5px;text-transform:uppercase;color:${c.fillInk};text-decoration:none">${escape(d.button.label)}&nbsp;&rarr;</a>
              </td>
            </tr></table>
          </td></tr>` : '';
  const closing = d.closing ? `
          <tr><td align="center" style="padding:0 0 22px"><p class="muted" style="margin:0;font:italic 17px/1.45 ${SERIF};color:${c.muted}">${escape(d.closing)}</p></td></tr>` : '';
  const small = (d.small ?? []).map((t) => `<p class="muted" style="margin:0 0 6px;font:13px/1.5 ${FONT};color:${c.muted}">${escape(t)}</p>`).join('');
  // On top: the name in spaced capitals; at Christmas inside a wine-red band with a gold double line, joined to the card.
  const brand = d.xmas ? `
      <tr><td align="center" class="band" style="background:${c.band};border-bottom:4px double ${c.gold};padding:17px 10px 15px;
        font:600 12px/1 ${FONT};letter-spacing:4px;text-transform:uppercase;color:${c.bandInk}">
        <span class="gold" style="color:${c.gold}">&#10022;</span>&nbsp;&nbsp;Wunschliste&nbsp;&nbsp;<span class="gold" style="color:${c.gold}">&#10022;</span>
      </td></tr>` : `
      <tr><td align="center" class="brand" style="padding:0 0 18px;font:600 12px/1 ${FONT};letter-spacing:4px;text-transform:uppercase;color:${c.accent}">
        Wunschliste
      </td></tr>`;
  const cardTop = d.xmas ? 'border-top:0' : `border-top:4px double ${c.gold}`;
  return `<!doctype html>
<html lang="${d.lang === 'en' ? 'en' : 'de'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escape(d.heading)}</title>
<style>
  @media (prefers-color-scheme: dark) {
    body, .page { background: ${k.bg} !important; }
    .card { background: ${k.card} !important; border-color: ${k.border} !important; border-top-color: ${k.gold} !important; }
    .ink, .card h1 { color: ${k.ink} !important; }
    .muted { color: ${k.muted} !important; }
    .brand { color: ${k.accent} !important; }
    .gold { color: ${k.gold} !important; }
    .gl { background: ${k.gold} !important; }
    .badge { background: ${k.soft} !important; border-color: ${k.gold} !important; }
    .code { background: ${k.soft} !important; border-color: ${k.gold} !important; color: ${k.ink} !important; }
    .btnbox { background: ${k.fill} !important; }
    .btn { color: ${k.fillInk} !important; border-color: ${k.fillFrame} !important; }${d.xmas ? `
    .band { background: ${k.band} !important; color: ${k.bandInk} !important; border-bottom-color: ${k.gold} !important; }` : ''}
  }
</style>
</head>
<body style="margin:0;padding:0;background:${c.bg}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escape(d.preheader)}&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>
<table role="presentation" class="page" width="100%" cellpadding="0" cellspacing="0" style="background:${c.bg}">
  <tr><td align="center" style="padding:30px 14px 36px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:500px">${brand}
      <tr><td class="card" style="background:${c.card};border:1px solid ${c.border};${cardTop};padding:30px 26px 10px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
          <tr><td align="center" style="padding:0 0 16px">
            <div class="badge" style="display:inline-block;width:62px;height:62px;border:3px double ${c.gold};background:${c.soft};
              font:30px/62px ${FONT};text-align:center">${escape(d.icon)}</div>
          </td></tr>
          <tr><td align="center"><h1 style="margin:0 0 12px;font:700 31px/1.15 ${SERIF};color:${c.ink}">${escape(d.heading)}</h1></td></tr>
          <tr><td align="center" style="padding:0 0 22px">${ornament(64, c.gold, mark)}</td></tr>
          <tr><td>${d.lines.map(p).join('')}</td></tr>${code}${button}${closing}
        </table>
      </td></tr>
      <tr><td align="center" style="padding:22px 10px 0">
        <div style="padding:0 0 14px">${ornament(40, c.gold, mark)}</div>
        ${small}
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}
