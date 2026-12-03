// The designed version of a mail: plain HTML with inline styles and tables, no pictures and nothing loaded from elsewhere,
// so it looks the same in Gmail, Outlook and on a phone, and nobody can see whether it was opened.
// Colors from the everyday look of the app (css/theme-neon.css): light by default, dark where the mail program allows it.

export interface Design {
  preheader: string; // the grey line next to the subject in the inbox
  heading: string;
  lines: string[];
  code?: string; // shown big, for the confirmation code
  button?: { label: string; url: string };
  small?: string[];
}

const LIGHT = { bg: '#ebe4d6', card: '#f7f2e8', border: '#cdc1ab', ink: '#1f1b16', muted: '#574f43', accent: '#005f70', star: '#a8004f' };
const DARK = { bg: '#0a0b0f', card: '#12141a', border: '#242833', ink: '#e9ecf2', muted: '#a2a9b6', accent: '#22e4ff', star: '#ff3d9a' };
const FONT = "'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const DISPLAY = "'Chakra Petch', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

export const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function renderHtml(d: Design): string {
  const c = LIGHT;
  const p = (text: string) => `<p style="margin:0 0 14px;font:16px/1.55 ${FONT};color:${c.ink}">${escape(text)}</p>`;
  const code = d.code ? `
          <tr><td style="padding:6px 0 20px">
            <div class="code" style="display:inline-block;padding:14px 22px;border:1px solid ${c.border};border-radius:10px;background:${c.bg};
              font:700 32px/1 ${DISPLAY};letter-spacing:8px;color:${c.ink}">${escape(d.code)}</div>
          </td></tr>` : '';
  const button = d.button ? `
          <tr><td style="padding:6px 0 22px">
            <a class="btn" href="${escape(d.button.url)}" style="display:inline-block;padding:14px 26px;border-radius:10px;background:${c.accent};
              font:700 16px/1 ${FONT};color:#ffffff;text-decoration:none">${escape(d.button.label)}</a>
          </td></tr>` : '';
  const small = (d.small ?? []).map((t) => `<p class="muted" style="margin:0 0 8px;font:13px/1.5 ${FONT};color:${c.muted}">${escape(t)}</p>`).join('');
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
    .card { background: ${DARK.card} !important; border-color: ${DARK.border} !important; }
    .card p, .card h1, .code { color: ${DARK.ink} !important; }
    .code { background: ${DARK.bg} !important; border-color: ${DARK.border} !important; }
    .muted, .card .muted { color: ${DARK.muted} !important; }
    .btn { background: ${DARK.accent} !important; color: ${DARK.bg} !important; }
    .brand { color: ${DARK.ink} !important; }
    .star { color: ${DARK.star} !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:${c.bg}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escape(d.preheader)}</div>
<table role="presentation" class="page" width="100%" cellpadding="0" cellspacing="0" style="background:${c.bg}">
  <tr><td align="center" style="padding:28px 14px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px">
      <tr><td style="padding:0 6px 14px;font:700 18px/1 ${DISPLAY};color:${c.ink}" class="brand">
        <span class="star" style="color:${c.star}">&#10022;</span>&nbsp;Wunschliste
      </td></tr>
      <tr><td class="card" style="background:${c.card};border:1px solid ${c.border};border-radius:14px;padding:26px 24px 10px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
          <tr><td><h1 style="margin:0 0 14px;font:700 22px/1.25 ${DISPLAY};color:${c.ink}">${escape(d.heading)}</h1></td></tr>
          <tr><td>${d.lines.map(p).join('')}</td></tr>${code}${button}
        </table>
      </td></tr>
      <tr><td style="padding:16px 8px 0">${small}</td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}
