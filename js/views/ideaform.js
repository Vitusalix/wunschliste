// Add/edit sheet for a gift idea (016_gifts.sql): name, link, price, note and up to six pictures.
// The pictures go to gift-images, into "<circle>/<gifted person>/<own id>", which the gifted person can never read.
import { h, icon, sheet, field, busy, toast, safeUrl } from '../ui.js';
import { state, actions, sharedCircles } from '../store.js';
import { uploadImage, removeImages, wishImage, MAX_IMAGES } from '../images.js';
import { formatPrice } from '../price.js';
import { personal, OWN_LINK_FIX } from '../ownlink.js';

// owner: the person the idea is for. gift: an idea of mine to change, or null for a new one.
export function openIdeaForm(owner, gift = null) {
  const circles = sharedCircles(owner.id);
  if (!gift && !circles.length) return Promise.resolve(false);
  let items = (gift?.image_paths || []).map((path) => ({ path }));
  const removed = [];
  let added = 0;

  return sheet(gift ? 'Idee bearbeiten' : `Idee für ${owner.display_name}`, (close) => {
    const title = h('input', { maxlength: 120, value: gift?.title || '', placeholder: 'z. B. Kochkurs für zwei', autocomplete: 'off' });
    const url = h('input', { type: 'url', inputmode: 'url', maxlength: 2000, value: gift?.url || '', placeholder: 'https://…', autocomplete: 'off' });
    const price = h('input', { maxlength: 30, value: gift?.price || '', placeholder: 'z. B. 25', autocomplete: 'off' });
    price.addEventListener('blur', () => { price.value = formatPrice(price.value) || price.value.trim(); });
    const note = h('textarea', { rows: 3, maxlength: 1000, placeholder: 'Wo es das gibt, welche Größe, …' });
    note.value = gift?.note || '';
    const circle = circles.length > 1 && !gift
      ? h('select', null, circles.map((c) => h('option', { value: c.id }, c.name))) : null;
    const ownLink = h('p', { class: 'field-hint warn-text', 'aria-live': 'polite' });
    const holdsOwnLink = () => {
      const found = personal(url.value, title.value, price.value, note.value);
      ownLink.textContent = found ? OWN_LINK_FIX : '';
      return found;
    };
    [title, url, price, note].forEach((el) => el.addEventListener('input', holdsOwnLink));

    const thumbs = h('div', { class: 'thumbs' });
    const fileInput = h('input', { type: 'file', accept: 'image/*', multiple: true, class: 'visually-hidden' });
    const renderThumbs = () => {
      thumbs.replaceChildren(...items.map((item, index) => {
        let img;
        if (item.file) {
          img = h('img', { alt: '' });
          img.src = URL.createObjectURL(item.file);
        } else {
          img = wishImage(item.path, '');
        }
        item.key = item.key || item.path || `new-${added += 1}`;
        return h('div', { class: 'thumb', 'data-key': item.key }, img,
          h('button', { class: 'thumb-remove', type: 'button', 'aria-label': 'Bild entfernen', onClick: () => {
            const [gone] = items.splice(index, 1);
            if (gone.path) removed.push(gone.path);
            renderThumbs();
          } }, '×'));
      }));
    };
    renderThumbs();
    fileInput.addEventListener('change', () => {
      for (const file of fileInput.files || []) {
        if (items.length >= MAX_IMAGES) { toast(`Höchstens ${MAX_IMAGES} Bilder pro Idee.`, 'error'); break; }
        if (file.size > 0) items.push({ file });
      }
      fileInput.value = '';
      renderThumbs();
    });
    const pick = h('button', { class: 'btn ghost small', type: 'button', onClick: () => fileInput.click() }, icon('image'), 'Bild hinzufügen');

    const save = h('button', { class: 'btn primary', type: 'submit' }, gift ? 'Speichern' : 'Idee speichern');
    const form = h('form', { class: 'stack', novalidate: true },
      field('Was?', title),
      circle ? field('Für welche Gruppe?', circle, 'Nur die anderen dieser Gruppe sehen die Idee.') : null,
      field('Link (optional)', url),
      field('Preis (optional)', price),
      field('Notiz (optional)', note),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Bilder (optional)'), thumbs, fileInput, pick),
      ownLink,
      h('p', { class: 'field-hint' }, icon('lock'), ` ${owner.display_name} sieht diese Idee nie, auch nicht die Bilder.`),
      h('div', { class: 'row end' }, save));

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (holdsOwnLink()) return;
      const fields = {
        title: title.value.trim(),
        url: url.value.trim() || null,
        price: price.value.trim() || null,
        note: note.value.trim() || null,
      };
      if (!fields.title) {
        toast('Bitte gib der Idee einen Namen.', 'error');
        title.focus();
        return;
      }
      if (fields.url && !/^https?:\/\//i.test(fields.url)) fields.url = `https://${fields.url}`;
      if (fields.url && !safeUrl(fields.url)) {
        toast('Der Link sieht nicht richtig aus.', 'error');
        url.focus();
        return;
      }
      const circleId = gift?.circle_id || circle?.value || circles[0].id;
      busy(save, async () => {
        const paths = [];
        for (const item of items) {
          item.path = item.path || await uploadImage(item.file, `${circleId}/${owner.id}/${state.me.id}`);
          paths.push(item.path);
        }
        fields.image_paths = paths;
        if (gift) await actions.updateGift(gift.id, fields);
        else await actions.addGift(circleId, owner.id, fields);
        if (removed.length) removeImages(removed).catch(() => {});
        close(true);
        toast(gift ? 'Gespeichert' : 'Idee gespeichert. Die anderen sehen sie jetzt.');
      });
    });
    return form;
  });
}
