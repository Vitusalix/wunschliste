// The real files of the app with an invented data layer, for the iPhone simulator. Nothing is sent anywhere else.
// The page reports once what it sees: GET /report?page=...&...  (kept in pictures/<page>.txt)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const APP = path.dirname(import.meta.dirname);
const OUT = path.join(APP, 'pictures');
const PORT = 8777;
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8',
  woff2: 'font/woff2', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json',
  webm: 'audio/webm', m4a: 'audio/mp4', mp4: 'audio/mp4' };
const CSP = "default-src 'self' 'unsafe-inline' data: blob:";
const CONFIG = "export const SUPABASE_URL = 'x', SUPABASE_KEY = 'x', SUPABASE_JS = './fake-client.js';";
const SHIM = `<script>(() => { const q = new URLSearchParams(location.search);
  const s = { 'wunschliste-look': JSON.stringify({ look: q.get('look') || 'edel', lookYear: new Date().getFullYear(), mode: q.get('mode') || 'dark' }) };
  if (q.get('install')) s['wunschliste-install'] = q.get('install');
  Storage.prototype.getItem = (k) => (k in s ? s[k] : null); Storage.prototype.setItem = (k, v) => { s[k] = String(v); }; Storage.prototype.removeItem = (k) => { delete s[k]; };
  try { Object.defineProperty(navigator, 'serviceWorker', { value: { register: async () => { throw 0; }, getRegistration: async () => null, addEventListener() {} } }); } catch { /* not there */ }
  const errors = []; addEventListener('error', (e) => errors.push(e.message)); addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)));
  const say = (done) => { const r = { page: q.get('page'), done, ua: navigator.userAgent, width: innerWidth, height: innerHeight, dpr: devicePixelRatio,
    sideways: document.documentElement.scrollWidth - innerWidth, words: document.querySelector('main')?.innerText.length || 0, errors: errors.join(' | ').slice(0, 300) };
    fetch('/report?' + new URLSearchParams(r)); };
  addEventListener('load', () => { let n = 200; const t = setInterval(() => { const ready = (document.querySelector('main')?.innerText.length || 0) > 20;
    if (!ready && --n) return; clearInterval(t); setTimeout(() => say(ready), 1500); }, 100); }); })();</script>`;

fs.mkdirSync(OUT, { recursive: true });
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/report') {
    const page = String(url.searchParams.get('page')).replace(/[^a-z]/g, '') || 'unknown';
    fs.writeFileSync(path.join(OUT, `${page}.txt`), [...url.searchParams].map(([k, v]) => `${k}: ${v}`).join('\n'));
    res.writeHead(204); res.end();
    return;
  }
  const file = url.pathname.replace(/^\/now\//, '') || 'index.html';
  try {
    const full = path.resolve(APP, file);
    if (!url.pathname.startsWith('/now/') || !full.startsWith(APP + path.sep) || file.startsWith('.')) throw new Error('outside');
    let body = file === 'js/config.js' ? CONFIG : fs.readFileSync(file === 'js/fake-client.js' ? path.join(import.meta.dirname, 'fake-client.js') : full);
    if (file === 'index.html') body = String(body).replace('<script src="js/look.js">', `${SHIM}<script src="js/look.js">`);
    const type = TYPES[file.split('.').pop()] || 'text/plain';
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (url.searchParams.has('range') && range) { // byte ranges, as the storage of the real server answers them (Safari wants them for audio)
      const size = body.length, start = range[1] ? Number(range[1]) : size - Number(range[2]);
      const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, 'Cache-Control': 'no-store' });
      res.end(body.subarray(start, end + 1));
      return;
    }
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store', 'Content-Security-Policy': CSP, ...(url.searchParams.has('range') ? { 'Accept-Ranges': 'bytes' } : {}) });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
}).listen(PORT, '127.0.0.1', () => console.log('server ready'));
