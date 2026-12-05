// Asks the edge function sort-list to sort a pasted list. Never throws: { answer } or { error }, and only what
// prepare() made goes out (lines with link numbers, no addresses). The messages belong to the errors.
import { sb } from './supa.js';
import { personal, OWN_LINK_FIX } from './ownlink.js';
import { t, mark } from './i18n.js';

const WAIT_MS = 100_000; // the function gives up after 2 x 45 s plus the pause between

const SAYS = {
  personal: mark(OWN_LINK_FIX),
  too_long: mark('Der Text ist zu lang für die KI. Teile ihn in zwei Hälften und sortiere sie nacheinander.'),
  limit: mark('Das waren viele Versuche kurz nacheinander. Bitte warte ein paar Minuten.'),
  busy: mark('Die KI ist gerade überlastet. Bitte versuch es in ein paar Minuten nochmal.'),
  timeout: mark('Die KI hat zu lange gebraucht. Bitte versuch es nochmal.'),
  unreachable: mark('Die KI ist gerade nicht erreichbar.'),
  refused: mark('Die KI wollte diese Liste nicht bearbeiten.'),
  bad_answer: mark('Die KI hat eine unbrauchbare Antwort geschickt. Bitte versuch es nochmal.'),
  empty: mark('Die KI hat keine Wünsche gefunden.'),
};
const REST = mark('Die KI ist gerade nicht verfügbar (Schlüssel fehlt oder Guthaben aufgebraucht).');

export function aiMessage(code) {
  return `${t(SAYS[code] || REST)} ${t('Unten steht die normale Erkennung.')}`;
}

async function send(lines) {
  const { data, error } = await sb.functions.invoke('sort-list', { body: { lines } });
  if (error) return { error: error.name === 'FunctionsFetchError' ? 'unreachable' : 'unavailable' };
  if (data?.answer) return { answer: data.answer };
  return { error: typeof data?.error === 'string' ? data.error : 'bad_answer' };
}

export async function askAi(prepared) {
  if (personal(...prepared.raw, prepared.raw.join(' '))) return { error: 'personal' };
  if (prepared.tooLong) return { error: 'too_long' };
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve({ error: 'timeout' }), WAIT_MS); });
  try {
    return await Promise.race([send(prepared.lines), late]);
  } catch (error) {
    console.warn('ai sort failed', error?.name);
    return { error: 'unreachable' };
  } finally {
    clearTimeout(timer);
  }
}
