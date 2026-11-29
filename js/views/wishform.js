// Add/edit sheet for a wish: a shop link fills in name, price and picture; several pictures possible.
import { h, icon, sheet, field, busy, toast, confirmSheet, safeUrl } from '../ui.js';
import { state, actions } from '../store.js';
import { uploadImage, removeImages, wishImage, pathsOf, MAX_IMAGES } from '../images.js';
import { fetchPreview, fetchImageFile, findUrl } from '../preview.js';
import { formatPrice, detectCurrency, stripCurrency } from '../price.js';

// wish: existing wish to edit, or null. prefill: { url, title } for a new wish (quick add, share, import).
export function openWishForm(wish = null, prefill = {}) {
  const editing = Boolean(wish);
  // Picture slots: { path } already stored, or { file } picked/pasted/fetched, not yet uploaded.
  let items = pathsOf(wish).map((path) => ({ path }));
  const removed = [];
  let added = 0;
  let lastAutoTitle = '';
  let lastLookup = '';

  return sheet(editing ? 'Wunsch bearbeiten' : 'Neuer Wunsch', (close) => {
    const url = h('input', { type: 'url', inputmode: 'url', maxlength: 2000, value: wish?.url || prefill.url || '',
      placeholder: 'Link aus dem Shop einfügen', autocomplete: 'off' });
    const title = h('input', { maxlength: 120, value: wish?.title || prefill.title || '',
      placeholder: 'z. B. Kuschelsocken', autocomplete: 'off' });
    const price = h('input', { maxlength: 30, value: wish?.price || '', placeholder: 'z. B. 25', autocomplete: 'off' });
    // Currency switch with a live preview; typing $ or € flips the switch by itself.
    let currency = detectCurrency(wish?.price || '') || 'EUR';
    const preview = h('p', { class: 'price-preview', 'aria-live': 'polite' });
    const CODES = ['EUR', 'USD'];
    const curButtons = CODES.map((code) => h('button', { type: 'button', role: 'radio',
      'aria-checked': String(code === currency), onClick: () => pickCurrency(code) }, code === 'EUR' ? '€ Euro' : '$ Dollar'));
    const showPreview = () => {
      const shown = formatPrice(price.value, currency);
      preview.textContent = shown ? `Wird angezeigt als: ca. ${shown}` : '';
    };
    const setCurrency = (code) => {
      currency = code;
      curButtons.forEach((btn, i) => btn.setAttribute('aria-checked', String(CODES[i] === code)));
      showPreview();
    };
    // A tap replaces a sign already in the field ("39 €" -> "39 $"); words like "ab" stay.
    const pickCurrency = (code) => {
      const typed = detectCurrency(price.value);
      if (typed && typed !== code) price.value = `${stripCurrency(price.value)} ${code === 'EUR' ? '€' : '$'}`;
      setCurrency(code);
    };
    price.addEventListener('input', () => {
      const typed = detectCurrency(price.value);
      if (typed && typed !== currency) setCurrency(typed);
      else showPreview();
    });
    showPreview();
    const note = h('textarea', { maxlength: 1000, rows: 3, placeholder: 'Größe, Farbe, was dir wichtig ist …' },
      wish?.note || '');
    const favorite = h('input', { type: 'checkbox', checked: Boolean(wish?.favorite) });
    const status = h('p', { class: 'autofill-status', 'aria-live': 'polite' });
    const thumbs = h('div', { class: 'thumbs' });
    const fileInput = h('input', { type: 'file', accept: 'image/*', multiple: true, class: 'visually-hidden' });

    const addFiles = (files) => {
      for (const file of files) {
        if (items.length >= MAX_IMAGES) {
          toast(`Höchstens ${MAX_IMAGES} Bilder pro Wunsch.`, 'error');
          break;
        }
        if (file && file.size > 0) items.push({ file });
      }
      renderThumbs();
    };

    const renderThumbs = () => {
      thumbs.replaceChildren(...items.map((item, index) => {
        let img;
        if (item.file) {
          img = h('img', { alt: '' });
          img.src = URL.createObjectURL(item.file);
        } else {
          img = wishImage(item.path, '');
        }
        item.key = item.key || item.path || `new-${added += 1}`; // so a swapped picture counts as a change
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
      addFiles([...(fileInput.files || [])]);
      fileInput.value = '';
    });

    const pasteImage = async () => {
      try {
        const clipItems = await navigator.clipboard.read();
        const files = [];
        for (const item of clipItems) {
          const type = item.types.find((t) => t.startsWith('image/'));
          if (type) files.push(new File([await item.getType(type)], 'eingefuegt', { type }));
        }
        if (files.length) addFiles(files);
        else toast('In der Zwischenablage ist kein Bild.', 'error');
      } catch {
        toast('Einfügen ging nicht. Bild lieber über „Fotos wählen“ hinzufügen.', 'error');
      }
    };

    // Shop link -> fill empty fields and fetch the picture.
    const lookup = async () => {
      const link = findUrl(url.value.trim());
      if (!link || link === lastLookup) return;
      lastLookup = link;
      if (url.value.trim() !== link) url.value = link;
      status.textContent = 'Hole Name, Preis und Bild aus dem Shop …';
      status.className = 'autofill-status busy';
      const info = await fetchPreview(link).catch(() => null);
      if (link !== lastLookup) return;
      if (!info) {
        status.textContent = 'Der Shop hat nichts verraten. Bitte Name selbst eintragen.';
        status.className = 'autofill-status';
        return;
      }
      if (info.title && (!title.value.trim() || title.value === lastAutoTitle)) {
        title.value = info.title;
        lastAutoTitle = info.title;
      }
      if (info.price && !price.value.trim()) {
        price.value = info.price;
        price.dispatchEvent(new Event('input'));
      }
      let gotImage = false;
      if (info.image && !items.length) {
        const file = await fetchImageFile(info.image).catch(() => null);
        if (file && !items.length) {
          addFiles([file]);
          gotImage = true;
        }
      }
      status.textContent = gotImage || items.length ? 'Ausgefüllt. Schau kurz drüber.' : 'Ausgefüllt, aber ohne Bild.';
      status.className = 'autofill-status done';
    };
    url.addEventListener('paste', () => setTimeout(lookup, 0));
    url.addEventListener('change', lookup);
    if (!editing && prefill.url) setTimeout(lookup, 0);

    const save = h('button', { class: 'btn primary', type: 'submit' }, editing ? 'Speichern' : 'Hinzufügen');
    const form = h('form', { class: 'stack', novalidate: true },
      field('Link (optional)', url, 'Mit Link füllt die App Name, Preis und Bild selbst aus.'),
      status,
      field('Was wünschst du dir?', title),
      field('Ungefährer Preis (optional)', price),
      h('div', { class: 'choice', role: 'radiogroup', 'aria-label': 'Währung' }, curButtons),
      preview,
      field('Notiz (optional)', note),
      h('label', { class: 'check' }, favorite, h('span', null, '★ Herzenswunsch')),
      h('div', { class: 'field' },
        h('span', { class: 'field-label' }, `Bilder (optional, bis zu ${MAX_IMAGES})`),
        thumbs,
        h('div', { class: 'row wrap' },
          h('button', { class: 'btn ghost small', type: 'button', onClick: () => fileInput.click() },
            icon('image'), 'Fotos wählen'),
          navigator.clipboard?.read ? h('button', { class: 'btn ghost small', type: 'button', onClick: pasteImage },
            'Kopiertes Bild einfügen') : null),
        fileInput),
      h('div', { class: 'row end' },
        editing ? h('button', { class: 'btn danger-ghost', type: 'button', onClick: async () => {
          const ok = await confirmSheet('Wunsch löschen?', `„${wish.title}“ wird von deiner Liste entfernt.`, 'Löschen', true);
          if (!ok) return;
          await busy(null, async () => {
            await actions.deleteWish(wish.id);
            close(true);
            toast('Wunsch gelöscht');
          });
        } }, 'Löschen') : null,
        save));

    // Pasting a picture anywhere in the sheet (e.g. a screenshot on a computer) adds it.
    form.addEventListener('paste', (event) => {
      const files = [...(event.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
      if (files.length) {
        event.preventDefault();
        addFiles(files);
      }
    });

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const link = url.value.trim() ? (findUrl(url.value.trim()) || url.value.trim()) : null;
      const fields = {
        title: title.value.trim(),
        url: link,
        price: price.value.trim() ? (formatPrice(price.value, currency) || price.value.trim()) : null,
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
        const paths = [];
        for (const item of items) {
          paths.push(item.path || await uploadImage(item.file, state.me.id));
        }
        fields.image_paths = paths;
        fields.image_path = null; // old single-picture column, replaced by image_paths
        if (editing) await actions.updateWish(wish.id, fields);
        else await actions.addWish(fields);
        if (removed.length) removeImages(removed).catch(() => {});
        close(true);
        toast(editing ? 'Gespeichert' : 'Wunsch hinzugefügt');
      });
    });
    return form;
  }, { prefilled: Boolean(prefill.url || prefill.title) });
}
