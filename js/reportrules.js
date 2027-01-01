// What feedback and error reports may carry (021). Plain functions without the app around them, tested in reportrules.test.mjs.
// The secret comes first: admins read the reports, and an admin may be the one the gifts are for. So nothing here names a
// person, a wish, a code or a text: the page is only its kind, server calls that have to do with gifts are only "gift action"
// (without the page), and messages lose everything in quotes, links, ids, mail addresses and long numbers.

// The kind of page for an address. #/p/<id> is "list" (somebody's list) or "chat", never whose.
export function pageKind(hash, meId) {
  const bare = String(hash || '').replace(/^#\/?/, '');
  if (/[=&?]/.test(bare)) return 'start'; // invitation and group codes, setup
  const [first, second, third] = bare.split('/');
  if (!first) return 'home';
  if (first === 'p') return second && second === meId ? 'me' : third === 'chat' ? 'chat' : 'list';
  if (first === 'dm') return 'chat'; // between two (031), never with whom
  const known = { me: 'me', chats: 'chats', admin: 'admin', hilfe: 'help', neuigkeiten: 'news', termine: 'dates', geld: 'money', einkauf: 'shopping', installieren: 'install', setup: 'start' };
  return known[first] || 'other';
}

// "Android Chrome 131", "iOS Safari 18 (App)": system, browser and its main version, nothing more.
export function deviceLabel(ua, installed = false) {
  const text = String(ua || '');
  const os = /Android/.test(text) ? 'Android' : /iPhone|iPad|iPod/.test(text) ? 'iOS' : /Windows/.test(text) ? 'Windows'
    : /Mac OS X|Macintosh/.test(text) ? 'Mac' : /Linux|CrOS/.test(text) ? 'Linux' : 'other';
  const browsers = [['Edge', /Edg(?:A|iOS)?\/(\d+)/], ['Samsung', /SamsungBrowser\/(\d+)/], ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/],
    ['Chrome', /(?:Chrome|CriOS)\/(\d+)/], ['Safari', /Version\/(\d+)[\d.]* (?:Mobile\/\S+ )?Safari/]];
  const hit = browsers.map(([name, re]) => [name, re.exec(text)]).find(([, m]) => m);
  return `${os} ${hit ? `${hit[0]} ${hit[1][1]}` : 'browser'}${installed ? ' (App)' : ''}`.slice(0, 60);
}

// An error message without anything a person typed or saw. "(reading 'x')" keeps its name: that is code, not content.
export function cleanMessage(text) {
  return String(text ?? '')
    .replace(/\((reading|setting) '([A-Za-z_$][\w$]{0,40})'\)/g, '($1 ‹$2›)')
    .replace(/https?:\/\/\S+/g, '<url>')
    .replace(/"[^"]*"|'[^']*'|`[^`]*`|„[^“”]*[“”]|“[^”]*”|‚[^‘’]*[‘’]|«[^»]*»/g, '…')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '<mail>')
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<id>')
    .replace(/\d{4,}/g, '#')
    .replace(/‹([\w$]+)›/g, "'$1'")
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

// Where in the code: the first line of the stack that is the app's own ("js/store.js:120"), else the first one at all
// (only host and file), else the file the browser named.
export function placeOf(stack, base, file, line) {
  const frames = [...String(stack || '').matchAll(/((?:https?|chrome-extension|moz-extension|safari-extension):\/\/[^\s)]+):(\d+):\d+/g)];
  const own = frames.find(([, url]) => base && url.startsWith(base));
  if (own) return `${own[1].slice(base.length).split(/[?#]/)[0]}:${own[2]}`;
  const any = frames[0] || (file ? [null, file, line] : null);
  if (!any) return 'unknown';
  if (base && String(any[1]).startsWith(base)) return `${String(any[1]).slice(base.length).split(/[?#]/)[0]}:${any[2] ?? 0}`;
  try {
    const url = new URL(any[1]);
    return `${url.host}/${url.pathname.split('/').pop()}:${any[2] ?? 0}`.slice(0, 200);
  } catch {
    return 'unknown';
  }
}

// From an extension or a script of somebody else: not ours to fix, so not reported.
export const foreign = (place) => /^[a-z]+-extension|^unknown$/.test(place) || /^[\w-]{32}\//.test(place);

// Server calls that tell nothing about gifts. Everything else (reservations, gifts, money, ideas, chat) is "gift action".
const SAFE_TABLES = new Set(['persons', 'devices', 'circles', 'circle_members', 'events', 'wishes', 'pulses']);
const SAFE_RPC = /^(?:delete_wish|reorder_wishes|set_my_photo|set_my_lang|save_push|delete_push|claim_invite|bootstrap|join_\w+|admin_\w+|mail_\w+|event_\w+|feedback_\w+)$/;
const SAFE_FUNCTIONS = new Set(['link-preview', 'mail', 'sort-list', 'translate']);

// Whether a failed answer of the server is worth a report, and as what: { place, message, secret } or null.
// Not reported: what the app expects and explains itself (a refusal the database raises on purpose, P0001; somebody else was
// faster, 409; too many, 429; signed out, 401; gone, 404) and everything below 400.
export function serverReport(url, method, status, body) {
  if (!(status >= 400)) return null;
  let path;
  try { path = new URL(url).pathname; } catch { return null; }
  const code = typeof body?.code === 'string' ? body.code : '';
  const plain = (secret, place, detail = '') => ({ place, secret,
    message: secret ? `HTTP ${status}` : cleanMessage(`HTTP ${status}${code ? ` ${code}` : ''}${detail ? ` ${detail}` : ''}`) });
  const rest = /^\/rest\/v1\/(?:rpc\/)?([a-z0-9_]+)/.exec(path);
  if (rest) {
    if (rest[1] === 'report_error') return null; // never about itself
    if (status < 500 && (code === 'P0001' || code === '23505' || [401, 404, 409, 429].includes(status))) return null;
    const isRpc = path.startsWith('/rest/v1/rpc/');
    const safe = isRpc ? SAFE_RPC.test(rest[1]) : SAFE_TABLES.has(rest[1]);
    return safe ? plain(false, isRpc ? `rpc ${rest[1]}` : `${String(method || 'GET').toUpperCase()} ${rest[1]}`, body?.message)
      : plain(true, 'gift action');
  }
  const fn = /^\/functions\/v1\/([a-z0-9-]+)/.exec(path);
  if (fn) {
    if (status < 500) return null; // the function answers bad requests itself, the app explains them
    const reason = typeof body?.error === 'string' && /^[a-z ]{1,30}$/.test(body.error) ? body.error : '';
    return SAFE_FUNCTIONS.has(fn[1]) ? plain(false, `function ${fn[1]}`, reason) : plain(true, 'gift action');
  }
  if (path.startsWith('/storage/v1/') && status >= 500) return plain(false, 'storage');
  if (path.startsWith('/auth/v1/') && status >= 500) return plain(false, `auth ${path.split('/')[3] || ''}`.trim());
  return null;
}
