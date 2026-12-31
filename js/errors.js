// Unexpected errors, reported by themselves without content (021, public.report_error): script errors, promises nobody
// caught, bugs the app caught itself, and failed server calls. What a report may carry is decided in reportrules.js. The same error goes out once per
// visit, and never more than 20 per visit; the server counts them together and limits each device per day.
// Before sign-in nothing is sent: reports wait (up to 10) until startReports() hands over the way to the server.
import { VERSION } from './version.js';
import { pageKind, deviceLabel, cleanMessage, placeOf, foreign, serverReport } from './reportrules.js';

const BASE = new URL('.', location.href).href.split(/[?#]/)[0];
const sent = new Set();
let waiting = [];
let send = null; // (args) => Promise
let meId = () => null;
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

function report(kind, place, message, page = pageKind(location.hash, meId())) {
  if (foreign(place)) return;
  const args = { kind, place: String(place).slice(0, 200), message: cleanMessage(message), page,
    device: deviceLabel(navigator.userAgent, installed()), app_version: VERSION };
  const key = `${kind}|${args.place}|${args.message}`;
  if (sent.has(key) || sent.size >= 20) return;
  sent.add(key);
  if (!send) {
    if (waiting.length < 10) waiting.push(args);
    return;
  }
  send(args).catch(() => {}); // a report that does not arrive is not worth another one
}

// Called once the person is known (js/app.js). rpc: the function that calls the database.
export function startReports(rpc, getMeId) {
  meId = getMeId;
  send = async (args) => { const { error } = await rpc('report_error', args); if (error) throw error; };
  const queued = waiting;
  waiting = [];
  for (const args of queued) send(args).catch(() => {});
}

addEventListener('error', (event) => {
  if (!(event instanceof ErrorEvent) || !event.message || /^Script error\.?$/.test(event.message)) return; // pictures, others' scripts
  const error = event.error;
  report('error', placeOf(error?.stack, BASE, event.filename, event.lineno),
    error instanceof Error ? `${error.name}: ${error.message}` : String(event.message).replace(/^Uncaught\s+/, ''));
});

addEventListener('unhandledrejection', (event) => {
  const reason = event.reason;
  const message = reason instanceof Error ? `${reason.name}: ${reason.message}` : typeof reason?.message === 'string' ? reason.message : String(reason);
  if (/fetch|network|load failed/i.test(message) && !navigator.onLine) return; // offline is no error of the app
  report('promise', placeOf(reason?.stack, BASE), message);
});

// Caught by the app, which only says "that did not work" (ui.js noteError). place: for errors the browser gives no stack.
addEventListener('caught-error', (event) => {
  const { error, place } = event.detail;
  const found = placeOf(error.stack, BASE);
  report('error', found === 'unknown' && place ? place : found, `${error.name}: ${error.message}`);
});

// fetch for the Supabase client (js/supa.js): answers as they are, failed ones reported on the side.
export async function watchedFetch(input, init) {
  const response = await fetch(input, init);
  if (response.status >= 400) {
    const url = typeof input === 'string' ? input : input?.url ?? String(input);
    const method = init?.method || input?.method || 'GET';
    response.clone().json().catch(() => null).then((body) => {
      const verdict = serverReport(url, method, response.status, body);
      if (verdict) report('server', verdict.place, verdict.message, verdict.secret ? null : undefined);
    });
  }
  return response;
}
