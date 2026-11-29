// Small DOM helpers. All user content goes in as text nodes, never as HTML.
import { dragToClose } from './sheetdrag.js';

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
    gift: 'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-2-4-6-4-6-1.5S10 7 12 7zm0 0c2-4 6-4 6-1.5S14 7 12 7z',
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
    look: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 3v18M12 8h6M12 12h9M12 16h6',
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

const HUES = [352, 145, 38, 200, 280, 20, 165];
export function avatar(name, size = '') {
  let hash = 0;
  for (const ch of name || '?') hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  const hue = HUES[hash % HUES.length];
  return h('span', { class: `avatar ${size}`, style: `--hue:${hue}` }, (name || '?').trim().charAt(0).toUpperCase());
}

export function relTime(iso) {
  const date = new Date(iso);
  const diff = (Date.now() - date.getTime()) / 1000;
  if (diff < 60) return 'gerade eben';
  if (diff < 3600) return `vor ${Math.floor(diff / 60)} Min.`;
  const sameDay = date.toDateString() === new Date().toDateString();
  const time = date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  if (sameDay) return `heute ${time}`;
  return `${date.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })} ${time}`;
}

export function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

let toastTimer;
export function toast(message, kind = 'info') {
  let box = document.getElementById('toast');
  if (!box) {
    box = h('div', { id: 'toast', role: 'status', 'aria-live': 'polite' });
    document.body.append(box);
  }
  box.textContent = message;
  box.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.className = 'toast'; }, kind === 'error' ? 5000 : 2600);
}

// Everything filled in inside a sheet, as one comparable text (fields, ticks, number of pictures).
function fieldState(panel) {
  const values = [...panel.querySelectorAll('input:not([type="file"]), textarea, select')]
    .map((el) => (el.type === 'checkbox' || el.type === 'radio' ? el.checked : el.value));
  return JSON.stringify([values, panel.querySelectorAll('.thumb').length]);
}

// Bottom sheet dialog. `build(close)` returns the content node. Resolves with the value passed to close().
export function sheet(title, build) {
  return new Promise((resolve) => {
    const backdrop = h('div', { class: 'sheet-backdrop' });
    const close = (value) => {
      // Slide down from wherever a pull left it (no sheet yet when build() closes right away).
      if (backdrop.firstElementChild) backdrop.firstElementChild.style.transition = '';
      backdrop.classList.add('closing');
      setTimeout(() => backdrop.remove(), 220);
      document.removeEventListener('keydown', onKey);
      resolve(value);
    };
    const onKey = (event) => { if (event.key === 'Escape') close(undefined); };
    const panel = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'sheet-grip' }),
      h('div', { class: 'sheet-head' },
        h('h2', null, title),
        h('button', { class: 'btn ghost small', type: 'button', onClick: () => close(undefined) }, 'Schließen')),
      build(close));
    backdrop.append(panel);
    backdrop.addEventListener('click', (event) => { if (event.target === backdrop) close(undefined); });
    document.addEventListener('keydown', onKey);
    document.body.append(backdrop);
    // Pulling down closes it, but never throws away something typed or picked without asking.
    const untouched = fieldState(panel);
    dragToClose(panel, backdrop, async (restore) => {
      if (fieldState(panel) === untouched) { close(undefined); return; }
      restore();
      if (await confirmSheet('Eingaben verwerfen?', 'Was du hier eingetragen hast, ist noch nicht gespeichert.',
        'Verwerfen', true)) close(undefined);
    });
    const first = panel.querySelector('input, textarea, select');
    if (first && !matchMedia('(pointer: coarse)').matches) first.focus();
  });
}

export function confirmSheet(title, text, okLabel, danger = false) {
  return sheet(title, (close) => h('div', { class: 'stack' },
    h('p', null, text),
    h('div', { class: 'row end' },
      h('button', { class: 'btn ghost', type: 'button', onClick: () => close(false) }, 'Abbrechen'),
      h('button', { class: `btn ${danger ? 'danger' : 'primary'}`, type: 'button', onClick: () => close(true) }, okLabel))));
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

export function friendlyError(error) {
  const msg = String(error?.message || error || '');
  if (/fetch|network|Failed to fetch/i.test(msg)) return 'Keine Verbindung. Bitte gleich nochmal versuchen.';
  if (/invalid code/i.test(msg)) return 'Dieser Link oder Code ist nicht (mehr) gültig.';
  if (/duplicate key|unique/i.test(msg)) return 'Das hat gerade schon jemand anderes übernommen.';
  if (/row-level security|permission/i.test(msg)) return 'Das ist leider nicht erlaubt.';
  if (/anonymous/i.test(msg)) return 'Anmeldung ist gerade nicht möglich (Einstellung im Server fehlt).';
  return 'Das hat nicht geklappt. Bitte nochmal versuchen.';
}
