// "Meine Wünsche": the owner edits their list and never sees reservations.
import { h, icon, sheet, field, busy, toast, confirmSheet, safeUrl, hostOf } from '../ui.js';
import { state, openWishesOf, actions } from '../store.js';
import { uploadImage, removeImage, wishImage } from '../images.js';

export function renderMyList() {
  const wishes = openWishesOf(state.me.id);
  return h('div', { class: 'page' },
    h('header', { class: 'page-head' },
      h('a', { class: 'back', href: '#/' }, icon('back'), 'Übersicht'),
      h('h1', null, 'Meine Wünsche')),
    h('p', { class: 'secret-note' }, icon('lock'),
      'Was die anderen davon besorgen, bleibt für dich geheim. So bleibt es eine Überraschung.'),
    h('button', { class: 'btn primary wide', type: 'button', onClick: () => openWishForm() },
      icon('plus'), 'Wunsch hinzufügen'),
    wishes.length
      ? h('ul', { class: 'cards' }, wishes.map(ownWishCard))
      : h('div', { class: 'empty' },
        h('p', { class: 'empty-title' }, 'Noch keine Wünsche'),
        h('p', null, 'Trag ein, worüber du dich freuen würdest. Ein Link zum Produkt hilft den anderen sehr.')));
}

function ownWishCard(wish) {
  const url = safeUrl(wish.url);
  return h('li', { class: 'card wish' },
    wish.image_path ? wishImage(wish.image_path) : null,
    h('div', { class: 'wish-body' },
      h('div', { class: 'wish-title' }, wish.favorite ? h('span', { class: 'fav', title: 'Herzenswunsch' }, '★') : null,
        wish.title),
      wish.price ? h('div', { class: 'wish-price' }, `ca. ${wish.price}`) : null,
      wish.note ? h('p', { class: 'wish-note' }, wish.note) : null,
      h('div', { class: 'row' },
        url ? h('a', { class: 'btn ghost small', href: url, target: '_blank', rel: 'noopener noreferrer' },
          icon('link'), hostOf(url)) : null,
        h('button', { class: 'btn ghost small', type: 'button', onClick: () => openWishForm(wish) }, 'Bearbeiten'))));
}

export function openWishForm(wish) {
  const editing = Boolean(wish);
  let pickedFile = null;
  let dropImage = false;

  sheet(editing ? 'Wunsch bearbeiten' : 'Neuer Wunsch', (close) => {
    const title = h('input', { name: 'title', maxlength: 120, required: true, value: wish?.title || '',
      placeholder: 'z. B. Kuschelsocken', autocomplete: 'off' });
    const url = h('input', { name: 'url', type: 'url', inputmode: 'url', maxlength: 2000, value: wish?.url || '',
      placeholder: 'https://…', autocomplete: 'off' });
    const price = h('input', { name: 'price', maxlength: 30, value: wish?.price || '', placeholder: 'z. B. 25 €',
      autocomplete: 'off' });
    const note = h('textarea', { name: 'note', maxlength: 1000, rows: 3,
      placeholder: 'Größe, Farbe, was dir wichtig ist …' }, wish?.note || '');
    const favorite = h('input', { type: 'checkbox', checked: Boolean(wish?.favorite) });
    const fileInput = h('input', { type: 'file', accept: 'image/*', class: 'visually-hidden' });
    const preview = h('div', { class: 'img-preview' });

    const showPreview = () => {
      preview.replaceChildren();
      if (pickedFile) {
        const img = h('img', { class: 'wish-img', alt: '' });
        img.src = URL.createObjectURL(pickedFile);
        preview.append(img);
      } else if (wish?.image_path && !dropImage) {
        preview.append(wishImage(wish.image_path));
      }
      const hasImage = pickedFile || (wish?.image_path && !dropImage);
      if (hasImage) {
        preview.append(h('button', { class: 'btn ghost small', type: 'button', onClick: () => {
          pickedFile = null;
          dropImage = true;
          showPreview();
        } }, 'Bild entfernen'));
      }
    };
    fileInput.addEventListener('change', () => {
      pickedFile = fileInput.files?.[0] || null;
      if (pickedFile) dropImage = false;
      showPreview();
    });
    showPreview();

    const save = h('button', { class: 'btn primary', type: 'submit' }, editing ? 'Speichern' : 'Hinzufügen');
    const form = h('form', { class: 'stack', novalidate: true },
      field('Was wünschst du dir?', title),
      field('Link (optional)', url, 'Zum Beispiel aus einem Online-Shop.'),
      field('Ungefährer Preis (optional)', price),
      field('Notiz (optional)', note),
      h('label', { class: 'check' }, favorite, h('span', null, '★ Herzenswunsch')),
      h('div', { class: 'field' },
        h('span', { class: 'field-label' }, 'Bild (optional)'),
        preview,
        h('button', { class: 'btn ghost', type: 'button', onClick: () => fileInput.click() }, icon('image'),
          'Foto auswählen'),
        fileInput),
      h('div', { class: 'row end' },
        editing ? h('button', { class: 'btn danger-ghost', type: 'button', onClick: async () => {
          const ok = await confirmSheet('Wunsch löschen?', `„${wish.title}“ wird von deiner Liste entfernt.`,
            'Löschen', true);
          if (!ok) return;
          await busy(null, async () => {
            await actions.deleteWish(wish.id);
            close(true);
            toast('Wunsch gelöscht');
          });
        } }, 'Löschen') : null,
        save));

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const fields = {
        title: title.value.trim(),
        url: url.value.trim() || null,
        price: price.value.trim() || null,
        note: note.value.trim() || null,
        favorite: favorite.checked,
      };
      if (!fields.title) {
        toast('Bitte gib dem Wunsch einen Namen.', 'error');
        title.focus();
        return;
      }
      if (fields.url && !/^https?:\/\//i.test(fields.url)) fields.url = `https://${fields.url}`;
      if (fields.url && !safeUrl(fields.url)) {
        toast('Der Link sieht nicht richtig aus.', 'error');
        url.focus();
        return;
      }
      busy(save, async () => {
        const oldPath = wish?.image_path || null;
        if (pickedFile) fields.image_path = await uploadImage(pickedFile, state.me.id);
        else if (dropImage) fields.image_path = null;
        if (editing) await actions.updateWish(wish.id, fields);
        else await actions.addWish(fields);
        if (oldPath && (pickedFile || dropImage)) removeImage(oldPath).catch(() => {});
        close(true);
        toast(editing ? 'Gespeichert' : 'Wunsch hinzugefügt');
      });
    });
    return form;
  });
}
