// The designed version of a mail: plain HTML with inline styles and tables, no pictures and nothing loaded from elsewhere,
// so it looks the same in Gmail, Outlook and on a phone, and nobody can see whether it was opened.
// Colors from the everyday look of the app (css/theme-neon.css): light by default, dark where the mail program allows it.
// The "pictures" are characters: an emoji in a round badge, stars as ornaments.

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

const LIGHT = { bg: '#ebe4d6', card: '#fbf7ef', border: '#d9cdb6', ink: '#1f1b16', muted: '#6a6052', accent: '#005f70', star: '#a8004f', soft: '#f1e6ea' };
const DARK = { bg: '#0a0b0f', card: '#12141a', border: '#242833', ink: '#e9ecf2', muted: '#a2a9b6', accent: '#22e4ff', star: '#ff3d9a', soft: '#2a1420' };
const FONT = "'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const SERIF = "Georgia, 'Times New Roman', serif";

export const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function renderHtml(d: Design): string {
  const c = LIGHT;
  const p = (text: string) => `<p style="margin:0 0 14px;font:16px/1.6 ${FONT};color:${c.ink}">${escape(text)}</p>`;
  const code = d.code ? `
          <tr><td align="center" style="padding:8px 0 22px">
            <div class="code" style="display:inline-block;padding:16px 24px 16px 32px;border:2px dashed ${c.star};border-radius:14px;background:${c.soft};
              font:700 34px/1 ${FONT};letter-spacing:10px;color:${c.ink}">${escape(d.code)}</div>
          </td></tr>` : '';
  const button = d.button ? `
          <tr><td align="center" style="padding:8px 0 24px">
            <a class="btn" href="${escape(d.button.url)}" style="display:inline-block;padding:15px 30px;border-radius:999px;background:${c.accent};
              font:700 16px/1 ${FONT};color:#ffffff;text-decoration:none">${escape(d.button.label)}&nbsp;&rarr;</a>
          </td></tr>` : '';
  const closing = d.closing ? `
          <tr><td style="padding:0 0 18px"><p class="muted" style="margin:0;font:italic 15px/1.5 ${SERIF};color:${c.muted}">${escape(d.closing)}</p></td></tr>` : '';
  const small = (d.small ?? []).map((t) => `<p class="muted" style="margin:0 0 6px;font:12px/1.5 ${FONT};color:${c.muted}">${escape(t)}</p>`).join('');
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
    .card { background: ${DARK.card} !important; border-color: ${DARK.border} !important; border-top-color: ${DARK.star} !important; }
    .card p, .card h1, .code, .brand { color: ${DARK.ink} !important; }
    .code { background: ${DARK.soft} !important; border-color: ${DARK.star} !important; }
    .badge { background: ${DARK.soft} !important; border-color: ${DARK.star} !important; }
    .muted, .card .muted { color: ${DARK.muted} !important; }
    .btn { background: ${DARK.accent} !important; color: ${DARK.bg} !important; }
    .star { color: ${DARK.star} !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:${c.bg}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escape(d.preheader)}&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>
<table role="presentation" class="page" width="100%" cellpadding="0" cellspacing="0" style="background:${c.bg}">
  <tr><td align="center" style="padding:30px 14px 36px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:500px">
      <tr><td align="center" class="brand" style="padding:0 0 18px;font:700 17px/1 ${SERIF};letter-spacing:0.5px;color:${c.ink}">
        <span class="star" style="color:${c.star}">&#10022;</span>&nbsp; Wunschliste &nbsp;<span class="star" style="color:${c.star}">&#10022;</span>
      </td></tr>
      <tr><td class="card" style="background:${c.card};border:1px solid ${c.border};border-top:5px solid ${c.star};border-radius:18px;padding:30px 26px 12px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
          <tr><td align="center" style="padding:0 0 14px">
            <div class="badge" style="display:inline-block;width:64px;height:64px;border-radius:50%;background:${c.soft};border:1px solid ${c.star};
              font:32px/64px ${FONT};text-align:center">${escape(d.icon)}</div>
          </td></tr>
          <tr><td align="center"><h1 style="margin:0 0 18px;font:700 26px/1.25 ${SERIF};color:${c.ink}">${escape(d.heading)}</h1></td></tr>
          <tr><td>${d.lines.map(p).join('')}</td></tr>${code}${button}${closing}
        </table>
      </td></tr>
      <tr><td align="center" style="padding:20px 10px 0">
        <p class="star" style="margin:0 0 10px;font:14px/1 ${FONT};letter-spacing:6px;color:${c.star}">&#10022;&#10023;&#10022;</p>
        ${small}
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}
