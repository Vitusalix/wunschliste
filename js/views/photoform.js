// The own profile photo (or a child's, 025: for caretakers and admins): a button with the face, a sheet to change or remove it, and a
// square crop where the picture is moved with a finger (or the mouse) and enlarged with two fingers, the wheel or
// the slider. What is saved is a 512 px jpeg drawn anew, so no location or camera data goes along.
import { h, icon, busy, toast, sheet, confirmSheet, avatar } from '../ui.js';
import { state, person } from '../store.js';
import { setMyPhoto, removeMyPhoto } from '../photos.js';
import { start, move, zoomTo, drawBox, OUT, MAX_ZOOM } from '../crop.js';
import { t } from '../i18n.js';

let who = null; // whose photo the open sheets are about: my id, or a child's
const whom = (id = who) => person(id) || state.me;
const face = (id) => avatar(whom(id).display_name, 'big', whom(id).photo_path);
const mine = () => whom().id === state.me.id;

// "Meine Wünsche" only replaces its cards when something changes, so the button renews its own face.
export function photoButton(id = state.me.id) {
  return h('button', { class: 'photo-action', type: 'button', 'data-person': id, 'aria-label': t('Profilfoto ändern'), title: t('Profilfoto'),
    onClick: () => openPhoto(id) }, face(id), h('span', { class: 'photo-badge', 'aria-hidden': 'true' }, icon('image')));
}
const renewButtons = () => document.querySelectorAll('.photo-action > .avatar')
  .forEach((old) => old.replaceWith(face(old.parentElement.dataset.person)));

export async function openPhoto(id = state.me.id) {
  who = id;
  await askPhoto();
  renewButtons();
}

async function askPhoto() {
  if (!whom().photo_path) { await choose(); return; }
  const name = whom().display_name;
  const answer = await sheet(t('Profilfoto'), (close) => h('div', { class: 'stack' },
    h('div', { class: 'photo-now' }, avatar(name, 'huge', whom().photo_path)),
    h('p', { class: 'muted' }, mine() ? t('Die anderen in deinen Gruppen sehen es neben deinem Namen.')
      : t('Die anderen in den Gruppen sehen es neben dem Namen von {name}.', { name })),
    h('div', { class: 'row end' },
      h('button', { class: 'btn danger-ghost', type: 'button', onClick: () => close('remove') }, t('Entfernen')),
      h('button', { class: 'btn primary', type: 'button', onClick: () => close('new') }, t('Neues Foto')))));
  if (answer === 'new') await choose();
  if (answer === 'remove' && await confirmSheet(t('Foto entfernen?'), mine() ? t('Statt des Fotos steht dann wieder dein Anfangsbuchstabe.')
    : t('Statt des Fotos steht dann wieder der Anfangsbuchstabe von {name}.', { name }), t('Entfernen'), true)) {
    try { await removeMyPhoto(whom().id); toast(t('Foto entfernt')); } catch (e) { console.warn(e); toast(t('Das ging gerade nicht. Versuch es bitte gleich nochmal.'), 'error'); }
  }
}

function pickFile() {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept: 'image/*' });
    input.addEventListener('change', () => resolve(input.files?.[0] || null));
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

// Upright as on the phone, and not bigger than needed for a 512 px photo with room to zoom.
async function loadBitmap(file) {
  const first = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const longest = Math.max(first.width, first.height);
  if (longest <= 2000) return first;
  const f = 2000 / longest;
  const small = await createImageBitmap(first, { resizeWidth: Math.round(first.width * f), resizeHeight: Math.round(first.height * f), resizeQuality: 'high' });
  first.close?.();
  return small;
}

async function choose() {
  const file = await pickFile();
  if (!file) return;
  let bitmap;
  try { bitmap = await loadBitmap(file); } catch {
    toast(t('Dieses Bild kann ich nicht öffnen. Versuch bitte ein anderes, zum Beispiel ein JPG.'), 'error');
    return;
  }
  await cropSheet(bitmap);
  bitmap.close?.();
}

const SIZE = 280; // side of the frame on screen, in CSS pixels

function cropSheet(bitmap) {
  return sheet(t('Foto zuschneiden'), (close) => {
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const canvas = h('canvas', { class: 'crop-frame', width: Math.round(SIZE * dpr), height: Math.round(SIZE * dpr), tabindex: '0',
      role: 'img', 'aria-label': t('Ausschnitt. Mit dem Finger oder den Pfeiltasten verschieben, mit Plus und Minus vergrößern.') });
    const ctx = canvas.getContext('2d');
    const zoom = h('input', { type: 'range', min: '1', max: String(MAX_ZOOM), step: '0.01', value: '1', 'aria-label': t('Vergrößern') });
    let view = start(SIZE, bitmap.width, bitmap.height);
    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, SIZE, SIZE);
      const b = drawBox(view, SIZE);
      ctx.drawImage(bitmap, b.x, b.y, b.w, b.h);
      zoom.value = String(view.zoom);
    };
    const at = (event) => { const r = canvas.getBoundingClientRect(); return { x: (event.clientX - r.left) * (SIZE / r.width), y: (event.clientY - r.top) * (SIZE / r.height) }; };

    zoom.addEventListener('input', () => { view = zoomTo(view, Number(zoom.value)); draw(); });
    const fingers = new Map();
    let spread = 0;
    const distance = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    canvas.addEventListener('pointerdown', (event) => {
      try { canvas.setPointerCapture(event.pointerId); } catch { /* a pointer the browser no longer knows */ }
      fingers.set(event.pointerId, at(event));
      if (fingers.size === 2) spread = distance();
    });
    canvas.addEventListener('pointermove', (event) => {
      const was = fingers.get(event.pointerId);
      if (!was) return;
      const now = at(event);
      fingers.set(event.pointerId, now);
      if (fingers.size === 1) view = move(view, now.x - was.x, now.y - was.y);
      else if (fingers.size === 2 && spread) {
        const next = distance();
        const [a, b] = [...fingers.values()];
        view = zoomTo(view, view.zoom * (next / spread), { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        spread = next;
      }
      draw();
    });
    const lift = (event) => { fingers.delete(event.pointerId); spread = fingers.size === 2 ? distance() : 0; };
    canvas.addEventListener('pointerup', lift);
    canvas.addEventListener('pointercancel', lift);
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      view = zoomTo(view, view.zoom * (event.deltaY < 0 ? 1.1 : 1 / 1.1), at(event));
      draw();
    }, { passive: false });
    canvas.addEventListener('keydown', (event) => {
      const step = { ArrowLeft: [10, 0], ArrowRight: [-10, 0], ArrowUp: [0, 10], ArrowDown: [0, -10] }[event.key];
      if (step) view = move(view, ...step);
      else if (event.key === '+' || event.key === '=') view = zoomTo(view, view.zoom * 1.1);
      else if (event.key === '-') view = zoomTo(view, view.zoom / 1.1);
      else return;
      event.preventDefault();
      draw();
    });
    draw();

    const save = h('button', { class: 'btn primary', type: 'button' }, t('Speichern'));
    save.addEventListener('click', () => busy(save, async () => {
      const out = h('canvas', { width: OUT, height: OUT });
      const c = out.getContext('2d');
      c.fillStyle = '#fff';
      c.fillRect(0, 0, OUT, OUT);
      const b = drawBox(view, OUT);
      c.drawImage(bitmap, b.x, b.y, b.w, b.h);
      const blob = await new Promise((resolve, reject) => out.toBlob((x) => (x ? resolve(x) : reject(new Error('photo encode failed'))), 'image/jpeg', 0.86));
      await setMyPhoto(blob, whom().id);
      close(true);
      toast(t('Gespeichert. Die anderen sehen jetzt dein Foto.'));
    }));
    return h('div', { class: 'stack' },
      h('p', { class: 'muted small' }, t('Verschieb das Foto mit dem Finger. Mit zwei Fingern oder dem Regler vergrößerst du es.')),
      h('div', { class: 'crop-wrap' }, canvas),
      h('label', { class: 'crop-zoom' }, icon('image'), zoom),
      h('div', { class: 'row end' }, save));
  });
}
