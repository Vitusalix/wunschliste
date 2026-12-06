// Full-screen picture viewer: swipe sideways between pictures, tap the background or "Schließen" to close.
import { h } from './ui.js';
import { imageUrl } from './images.js';
import { t } from './i18n.js';

export function openGallery(paths, start = 0) {
  if (!paths.length) return;
  const counter = h('span', { class: 'gallery-count' }, `${start + 1} / ${paths.length}`);
  const track = h('div', { class: 'gallery-track' }, paths.map((path) => {
    const img = h('img', { alt: '' });
    imageUrl(path).then((url) => { img.src = url; }).catch(() => {});
    return h('div', { class: 'gallery-slide' }, img);
  }));
  const close = () => {
    overlay.remove();
    document.removeEventListener('keydown', onKey);
  };
  const go = (step) => track.scrollBy({ left: step * track.clientWidth, behavior: 'smooth' });
  const onKey = (event) => {
    if (event.key === 'Escape') close();
    if (event.key === 'ArrowRight') go(1);
    if (event.key === 'ArrowLeft') go(-1);
  };
  const overlay = h('div', { class: 'gallery', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('Bilder') },
    h('div', { class: 'gallery-bar' }, paths.length > 1 ? counter : h('span'),
      h('button', { class: 'btn ghost small gallery-close', type: 'button', onClick: close }, t('Schließen'))),
    track);
  track.addEventListener('scroll', () => {
    const index = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
    counter.textContent = `${index + 1} / ${paths.length}`;
  }, { passive: true });
  track.addEventListener('click', (event) => { if (event.target === track || event.target.classList.contains('gallery-slide')) close(); });
  document.addEventListener('keydown', onKey);
  document.body.append(overlay);
  requestAnimationFrame(() => { track.scrollLeft = start * track.clientWidth; });
}
