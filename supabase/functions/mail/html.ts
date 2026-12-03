// The designed version of a mail: plain HTML with inline styles and tables, no pictures and nothing loaded from elsewhere,
// so it looks the same in Gmail, Outlook and on a phone, and nobody can see whether it was opened.
// Look of the app (css/theme-edel.css, css/edel.css): fine cream paper, night-blue ink, gold hairlines and double gold lines,
// sharp corners, small spaced capitals, titles in Cormorant Garamond where installed (no web fonts: Georgia otherwise).
// Light by default ("Edel"), dark where the mail program allows it ("Dunkel Edel"). The only "picture" is one emoji in a gold frame.

export interface Design {
  preheader: string; // the grey line next to the subject in the inbox
  icon: string; // one emoji, big on top of the card
  heading: string;
  lines: string[];
  code?: string; // shown big, for the confirmation code
  button?: { label: string; url: string };
  closing?: string; // a last warm line inside the card
  small?: string[];
}

const LIGHT = {
  bg: '#f6f1e7', card: '#fffdf8', border: '#e2d6bd', ink: '#1f2a3a', muted: '#5d5a52', accent: '#7d5f28',
  gold: '#b8954f', soft: '#f3ead6', fill: '#1f2a3a', fillInk: '#fffdf8', fillFrame: '#b8954f',
};
const DARK = {
  bg: '#141c28', card: '#1a2333', border: '#2e3a4e', ink: '#f3ecdf', muted: '#b9b0a0', accent: '#e2c784',
  gold: '#c9a45c', soft: '#243045', fill: '#c9a45c', fillInk: '#141c28', fillFrame: '#141c28',
};
// Classic book faces that come with the computer or phone (web fonts would have to be loaded or make the mail too big):
// Garamond (Windows with Office), Palatino (Windows and Mac), Baskerville (Mac, iPhone), Georgia and the phone's serif as the last step.
const FONT = "'Palatino Linotype', Palatino, 'Book Antiqua', Baskerville, Georgia, serif";
const SERIF = "'Cormorant Garamond', 'EB Garamond', Garamond, 'Palatino Linotype', Palatino, 'Book Antiqua', Baskerville, Georgia, serif";

export const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Two gold lines with a diamond in the middle, like the ornament under the greeting in the app.
function ornament(width: number): string {
  const c = LIGHT;
  const line = `<td width="${width}" valign="middle"><div class="gl" style="height:1px;line-height:1px;font-size:0;background:${c.gold}">&nbsp;</div></td>`;
  return `<table role="presentation" align="center" cellpadding="0" cellspacing="0"><tr>${line}
          <td valign="middle" class="gold" style="padding:0 10px;font:13px/1 ${SERIF};color:${c.gold}">&#9670;</td>${line}</tr></table>`;
}

export function renderHtml(d: Design): string {
  const c = LIGHT;
  const p = (text: string) => `<p class="ink" style="margin:0 0 14px;font:17px/1.65 ${FONT};color:${c.ink}">${escape(text)}</p>`;
  const code = d.code ? `
          <tr><td align="center" style="padding:6px 0 22px">
            <div class="code" style="display:inline-block;padding:16px 22px 16px 32px;border:3px double ${c.gold};background:${c.soft};
              font:600 34px/1 ${FONT};letter-spacing:10px;color:${c.ink}">${escape(d.code)}</div>
          </td></tr>` : '';
  // The big button of the app: night-blue field, a thin gold line just inside the edge, sharp corners.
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
  return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escape(d.heading)}</title>
<style>
  @media (prefers-color-scheme: dark) {
    body, .page { background: ${DARK.bg} !important; }
    .card { background: ${DARK.card} !important; border-color: ${DARK.border} !important; border-top-color: ${DARK.gold} !important; }
    .ink, .card h1 { color: ${DARK.ink} !important; }
    .muted { color: ${DARK.muted} !important; }
    .brand { color: ${DARK.accent} !important; }
    .gold { color: ${DARK.gold} !important; }
    .gl { background: ${DARK.gold} !important; }
    .badge { background: ${DARK.soft} !important; border-color: ${DARK.gold} !important; }
    .code { background: ${DARK.soft} !important; border-color: ${DARK.gold} !important; color: ${DARK.ink} !important; }
    .btnbox { background: ${DARK.fill} !important; }
    .btn { color: ${DARK.fillInk} !important; border-color: ${DARK.fillFrame} !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:${c.bg}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escape(d.preheader)}&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>
<table role="presentation" class="page" width="100%" cellpadding="0" cellspacing="0" style="background:${c.bg}">
  <tr><td align="center" style="padding:30px 14px 36px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:500px">
      <tr><td align="center" class="brand" style="padding:0 0 18px;font:600 12px/1 ${FONT};letter-spacing:4px;text-transform:uppercase;color:${c.accent}">
        Wunschliste
      </td></tr>
      <tr><td class="card" style="background:${c.card};border:1px solid ${c.border};border-top:4px double ${c.gold};padding:30px 26px 10px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
          <tr><td align="center" style="padding:0 0 16px">
            <div class="badge" style="display:inline-block;width:62px;height:62px;border:3px double ${c.gold};background:${c.soft};
              font:30px/62px ${FONT};text-align:center">${escape(d.icon)}</div>
          </td></tr>
          <tr><td align="center"><h1 style="margin:0 0 12px;font:700 31px/1.15 ${SERIF};color:${c.ink}">${escape(d.heading)}</h1></td></tr>
          <tr><td align="center" style="padding:0 0 22px">${ornament(64)}</td></tr>
          <tr><td>${d.lines.map(p).join('')}</td></tr>${code}${button}${closing}
        </table>
      </td></tr>
      <tr><td align="center" style="padding:22px 10px 0">
        <div style="padding:0 0 14px">${ornament(40)}</div>
        ${small}
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}
