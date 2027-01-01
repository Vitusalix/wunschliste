// Small DOM helpers. All user content goes in as text nodes, never as HTML.
import { dragToClose } from './sheetdrag.js';
import { OWN_LINK_FIX } from './ownlink.js';
import { joinError } from './joinrules.js';
import { t, locale } from './i18n.js';
import { toneOf } from './tones.js';

export { toneOf };

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'value' || key === 'checked' || key === 'disabled') el[key] = value;
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

export function icon(name) {
  const paths = {
    back: 'M15 5l-7 7 7 7',
    plus: 'M12 5v14M5 12h14',
    bell: 'M6 16v-5a6 6 0 0112 0v5l2 2H4l2-2zM10 20a2 2 0 004 0',
    gift: 'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-2-4-6-4-6-1.5S10 7 12 7zm0 0c2-4 6-4 6-1.5S14 7 12 7z',
    pen: 'M4 20l4-1 11-11-3-3L5 16zM14 6l3 3',
    chat: 'M4 5h16v11H9l-5 4z',
    link: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
    star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
    check: 'M5 12l5 5 9-10',
    send: 'M4 12l16-8-6 16-3-7z',
    menu: 'M4 7h16M4 12h16M4 17h16',
    image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01',
    lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',
    home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
    bauble: 'M12 9a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11zM10 6.5h4V9h-4zM12 6.5V4M7 13.5h10',
    help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.1.9-1.1 1.8M12 16.6h.01',
    gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1',
    look: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 3v18M12 8h6M12 12h9M12 16h6',
    calendar: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5',
    euro: 'M18 6.5A7 7 0 1 0 18 17.5M4 10h10M4 14h10',
    cart: 'M3 4h2l2.4 11h11L21 7H6.2M9 19.5h.01M18 19.5h.01',
    mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21',
    play: 'M8 5l11 7-11 7z',
    pause: 'M9 5v14M15 5v14',
    trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  };
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', paths[name] || '');
  svg.append(path);
  return svg;
}

export function safeUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

export function hostOf(value) {
  try { return new URL(value).hostname.replace(/^www\./, ''); } catch { return ''; }
}

// The color of a person (js/tones.js) is on the avatar and on the ribbons of their presents (css/gift.css).
// photo: the storage path of a profile photo (019), shown over the letter once it has loaded.
let photoUrl = null;
export function setPhotoSource(load) { photoUrl = load; } // js/photos.js: path -> Promise<url>
export function avatar(name, size = '', photo = null) {
  const node = h('span', { class: `avatar ${size} ${toneOf(name)}` }, (name || '?').trim().charAt(0).toUpperCase());
  if (photo && photoUrl) {
    const img = h('img', { class: 'avatar-photo', alt: '' });
    img.addEventListener('load', () => node.classList.add('has-photo'));
    img.addEventListener('error', () => img.remove());
    node.append(img);
    photoUrl(photo).then((url) => { img.src = url; }, () => img.remove());
  }
  return node;
}

export function relTime(iso) {
  const date = new Date(iso);
  const diff = (Date.now() - date.getTime()) / 1000;
  if (diff < 60) return t('gerade eben');
  if (diff < 3600) return t('vor {n} Min.', { n: Math.floor(diff / 60) });
  const sameDay = date.toDateString() === new Date().toDateString();
  const time = date.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  if (sameDay) return t('heute {time}', { time });
  return `${date.toLocaleDateString(locale(), { day: 'numeric', month: 'short' })} ${time}`;
}

export function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

let toastTimer;
// action: { label, run } adds a button, e.g. "Rückgängig"; such a toast stays a little longer.
export function toast(message, kind = 'info', action = null) {
  let box = document.getElementById('toast');
  if (!box) {
    box = h('div', { id: 'toast', role: 'status', 'aria-live': 'polite' });
    document.body.append(box);
  }
  box.textContent = message;
  if (action) {
    box.append(' ', h('button', { class: 'toast-action', type: 'button', onClick: () => { box.className = 'toast'; action.run(); } }, action.label));
  }
  box.className = `toast show ${kind}${action ? ' has-action' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.className = 'toast'; }, kind === 'error' || action ? 5000 : 2600);
}

// Everything filled in inside a sheet, as one comparable text (fields, ticks, pictures).
function fieldState(panel) {
  const values = [...panel.querySelectorAll('input:not([type="file"]), textarea, select')]
    .map((el) => (el.type === 'checkbox' || el.type === 'radio' ? el.checked : el.value));
  return JSON.stringify([values, [...panel.querySelectorAll('.thumb')].map((el) => el.dataset.key)]);
}

// Bottom sheet dialog. `build(close)` returns the content node. Resolves with the value passed to close().
// However a person closes it, something typed or picked is never thrown away without asking; only close() from
// inside (saved, deleted, picked) closes right away. draft: the input can also be kept for later (see wishform.js),
// with changed() = is there anything to ask about, offer() = keep it now (null if that is not possible), drop().
export function sheet(title, build, { closeButton = true, draft = null } = {}) {
  return new Promise((resolve) => {
    const backdrop = h('div', { class: 'sheet-backdrop' });
    let cancelQuestion = null;
    const close = (value) => {
      cancelQuestion?.(false); // saved in the meantime: nothing left to ask
      // Slide down from wherever a pull left it (no sheet yet when build() closes right away).
      if (backdrop.firstElementChild) backdrop.firstElementChild.style.transition = '';
      backdrop.classList.add('closing');
      setTimeout(() => backdrop.remove(), 220);
      document.removeEventListener('keydown', onKey);
      resolve(value);
    };
    let untouched = null;
    const tryClose = async (restore) => {
      if (!(draft ? draft.changed() : fieldState(panel) !== untouched)) { close(undefined); return; }
      restore?.();
      if (cancelQuestion) return;
      const focused = document.activeElement;
      const offer = draft?.offer() || null;
      const answer = await askUnsaved((cancel) => { cancelQuestion = cancel; }, offer);
      cancelQuestion = null;
      if (answer === 'discard') draft?.drop(Boolean(offer));
      if (answer) close(undefined);
      else if (!matchMedia('(pointer: coarse)').matches) focused?.focus(); // on a phone the keyboard would pop up again
    };
    // Escape is for the topmost sheet only. Holding the key down must not answer the question it has just raised.
    const onKey = (event) => {
      const top = [...document.querySelectorAll('.sheet-backdrop:not(.closing)')].pop();
      if (event.key === 'Escape' && !event.repeat && top === backdrop) tryClose();
    };
    const panel = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'sheet-grip' }),
      h('div', { class: 'sheet-head' },
        h('h2', null, title),
        closeButton ? h('button', { class: 'btn ghost small', type: 'button', onClick: () => tryClose() }, t('Schließen')) : null),
      build(close));
    backdrop.append(panel);
    backdrop.addEventListener('click', (event) => { if (event.target === backdrop) tryClose(); });
    document.addEventListener('keydown', onKey);
    document.body.append(backdrop);
    untouched = fieldState(panel);
    dragToClose(panel, backdrop, tryClose);
    const first = panel.querySelector('input, textarea, select');
    if (first && !matchMedia('(pointer: coarse)').matches) first.focus();
  });
}

// No "Schließen" at the top: there it would close the question, not the sheet the person wanted to close.
// Resolves with 'discard', 'keep' (only with an offer: { text, dropLabel }) or something falsy to go on editing.
function askUnsaved(onOpen, offer) {
  return sheet(offer ? t('Noch nicht gespeichert') : t('Eingaben verwerfen?'), (close) => {
    onOpen(close);
    const button = (kind, label, answer) => h('button', { class: `btn ${kind}${offer ? ' wide' : ''}`, type: 'button',
      onClick: () => close(answer) }, label);
    const go = button('ghost', t('Weiter bearbeiten'), false);
    // Takes the focus away from the field underneath, where Enter would save and the keyboard would stay open.
    setTimeout(() => go.focus({ preventScroll: true }), 0);
    return h('div', { class: 'stack' },
      h('p', null, offer ? offer.text : t('Was du hier eingetragen hast, ist noch nicht gespeichert.')),
      offer
        ? h('div', { class: 'choices' }, button('primary', t('Als Entwurf behalten'), 'keep'), go,
          button('danger-ghost', offer.dropLabel, 'discard'))
        : h('div', { class: 'row end' }, go, button('danger', t('Verwerfen'), 'discard')));
  }, { closeButton: false });
}

// careful: for a question that a double tap must not answer. "Abbrechen" has the focus, and neither the second tap of a
// double tap nor a key that is still held down counts.
export function confirmSheet(title, text, okLabel, danger = false, careful = false) {
  let cancel;
  const answer = sheet(title, (close) => {
    cancel = h('button', { class: 'btn ghost', type: 'button', onClick: () => close(false) }, t('Abbrechen'));
    return h('div', { class: 'stack' },
      h('p', null, text),
      h('div', { class: 'row end' }, cancel,
        h('button', { class: `btn ${danger ? 'danger' : 'primary'}`, type: 'button', onClick: () => close(true) }, okLabel)));
  });
  if (careful) waitForCalmHands(cancel);
  return answer;
}

const DOUBLE_TAP = 500; // ms, as long as Windows waits for the second click
function waitForCalmHands(cancel) {
  const backdrop = cancel.closest('.sheet-backdrop');
  const opened = performance.now();
  // The time of the tap itself, not of now: on a slow phone the second tap may be handled late.
  const soon = (event) => event.timeStamp - opened < DOUBLE_TAP;
  let early = false; // the press began too soon: its click does not count, however late the finger goes up
  backdrop.addEventListener('pointerdown', (event) => { early = soon(event); }, true);
  // Pressing a button moves the focus to it, and beside one takes it away: the space bar would then answer the question.
  backdrop.addEventListener('mousedown', (event) => { if (early) event.preventDefault(); }, true);
  backdrop.addEventListener('click', (event) => {
    if (soon(event) || (early && event.detail)) event.stopImmediatePropagation(); // no detail: pressed by key
  }, true);
  backdrop.addEventListener('keydown', (event) => { if (event.repeat && event.key === 'Enter') event.preventDefault(); });
  cancel.focus({ preventScroll: true });
}

export function field(label, input, hint) {
  return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), input,
    hint ? h('span', { class: 'field-hint' }, hint) : null);
}

// Runs an async action with a busy button and a friendly error toast.
export async function busy(button, action) {
  if (button) button.disabled = true;
  try {
    return await action();
  } catch (error) {
    console.error(error);
    toast(friendlyError(error), 'error');
    return undefined;
  } finally {
    if (button) button.disabled = false;
  }
}

// A caught error that points at a bug, not at the connection or the server: js/errors.js reports it like an uncaught one.
const BUG = /^(TypeError|ReferenceError|RangeError|InvalidStateError|NotSupportedError|EncodingError|NotReadableError)$/;
export function noteError(error, place = '') {
  if (BUG.test(error?.name)) dispatchEvent(new CustomEvent('caught-error', { detail: { error, place } }));
}

export function friendlyError(error) {
  if (error?.friendly) return error.message; // already said in plain words (see mail.js)
  const msg = String(error?.message || error || '');
  if (/fetch|network|Failed to fetch/i.test(msg)) return t('Keine Verbindung. Bitte gleich nochmal versuchen.');
  if (msg === 'personal link') return t(OWN_LINK_FIX);
  if (joinError(msg)) return joinError(msg);
  if (/invalid code/i.test(msg)) return t('Dieser Link oder Code ist nicht (mehr) gültig.');
  if (/pick circle/i.test(msg)) return t('Bitte wähl oben im Chat die Gruppe, dann nochmal senden.'); // chat per group (023)
  if (/unknown circle/i.test(msg)) return t('Das geht in dieser Gruppe nicht (mehr). Bitte die App neu laden.');
  // children and their caretakers (025)
  if (/unknown caretaker/i.test(msg)) return t('Wer die Liste pflegt, muss mit dem Kind in einer gemeinsamen Gruppe sein.');
  if (/cannot care for admins/i.test(msg)) return t('Die Liste von jemandem aus der Verwaltung kann niemand sonst pflegen.');
  if (/has own device/i.test(msg)) return t('Diese Person hat schon ein eigenes Handy mit der App.');
  if (/unknown person/i.test(msg)) return t('Diese Person gibt es hier nicht (mehr). Bitte die App neu laden.');
  // news to everyone (026)
  if (/empty news/i.test(msg)) return t('Bitte zuerst etwas schreiben.');
  if (/news too long/i.test(msg)) return t('Das ist zu lang: höchstens 2000 Zeichen.');
  if (/unknown news/i.test(msg)) return t('Diese Neuigkeit gibt es nicht mehr. Bitte die App neu laden.');
  // the tick "gekauft" on the shopping list (027)
  if (/bad amount/i.test(msg)) return t('Bitte einen Betrag zwischen 0 und 100.000 € eingeben.');
  if (/not your reservation|not yours/i.test(msg)) return t('Das besorgst du nicht (mehr). Bitte die App neu laden.');
  if (/duplicate key|unique/i.test(msg)) return t('Das hat gerade schon jemand anderes übernommen.');
  if (/direct_messages_two_people/i.test(msg)) return t('Der Testchat geht erst nach dem nächsten Update des Servers.'); // before 032
  if (/too many voice messages/i.test(msg)) return t('Für heute genug Sprachnachrichten.'); // 030: 30 a day
  if (/row-level security|permission/i.test(msg)) return t('Das ist leider nicht erlaubt.');
  if (/anonymous/i.test(msg)) return t('Anmeldung ist gerade nicht möglich (Einstellung im Server fehlt).');
  noteError(error);
  return t('Das hat nicht geklappt. Bitte nochmal versuchen.');
}
