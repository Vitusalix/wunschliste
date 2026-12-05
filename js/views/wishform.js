// Add/edit sheet for a wish: a shop link fills in name, price and picture; several pictures possible.
// A new wish is kept as a draft on this device while it is typed (js/drafts.js), until it is saved or thrown away.
import { h, icon, sheet, field, busy, toast, confirmSheet, safeUrl, plural } from '../ui.js';
import { state, actions, loadAll } from '../store.js';
import { uploadImage, removeImages, wishImage, pathsOf, MAX_IMAGES } from '../images.js';
import { fetchPreview, fetchImageFile, findUrl } from '../preview.js';
import { formatPrice, detectCurrency, stripCurrency } from '../price.js';
import { personal, OWN_LINK_FIX } from '../ownlink.js';
import { noteAfterShop } from '../share.js';
import { saveDraft, removeDraft, isEmpty, contentOf, makeAttempt, findSaved } from '../drafts.js';
import { groupOf } from '../orview.js';

const draftsChanged = () => dispatchEvent(new Event('wishlist-drafts'));

// wish: existing wish to edit, or null. prefill for a new wish: { url, title } (quick add), { url, title, note, shared }
// (shared to the app, js/share.js), { orWith } ("+ Oder …": one of the two is enough, js/orview.js) or { draft }.
export function openWishForm(wish = null, prefill = {}) {
  const editing = Boolean(wish);
  const draft = (!editing && prefill.draft) || null;
  const start = draft || prefill;
  const ownOpen = (id) => state.wishes.find((w) => w.id === id && w.owner_id === state.me?.id && !w.deleted_at && !w.gifted_at);
  const orWith = editing ? null : ownOpen(prefill.orWith?.id || draft?.orWith); // from a draft only while that wish is there
  // Picture slots: { path } already stored, { file } picked or pasted, { file, shop } fetched from the shop.
  let items = pathsOf(wish).map((path) => ({ path }));
  const removed = [];
  let added = 0;
  // A shared text is a suggestion for the name: the shop may replace it, then it goes into the note (not kept in drafts).
  const sharedName = !draft && prefill.shared ? prefill.title : '';
  let lastAutoTitle = draft?.autoTitle || sharedName;
  let lastLookup = '';

  // ---------- draft of a new wish ----------
  const owner = state.me?.id;
  const draftId = draft?.id || crypto.randomUUID();
  let ended = false; // saved, thrown away or closed: a late answer from the shop must not write anything any more
  let lookedUp = draft?.looked ? draft.url : null; // the link the shop has already answered for
  let pendingShop = draft?.shopImage || null; // shop picture that is still to be fetched
  let attempt = draft?.attempt || null;
  let current = null; // the form as a draft, set below as soon as the fields exist
  const ownPhotos = () => items.filter((item) => item.file && !item.shop).length;
  const missingPhotos = () => (ownPhotos() ? 0 : draft?.photos || 0);
  const keep = () => {
    if (editing || ended) return false;
    if (isEmpty(current())) { removeDraft(owner, draftId); return false; }
    return saveDraft(owner, current());
  };
  const drop = () => { ended = true; removeDraft(owner, draftId); draftsChanged(); };
  const keeping = editing ? null : {
    // An opened draft is kept while typing, so there is only something to ask if not everything could be kept.
    changed: () => (draft
      ? (!isEmpty(current()) && !keep()) || ownPhotos() > 0
      : !isEmpty(current()) || current().favorite || items.length > 0),
    offer: () => (keep() ? {
      text: 'Als Entwurf bleibt es auf diesem Gerät und liegt oben in „Meine Wünsche“.'
        + (ownPhotos() ? ' Eigene Fotos kommen nicht mit, die wählst du dann neu.' : ''),
      dropLabel: draft ? 'Entwurf löschen' : 'Verwerfen',
    } : null),
    // Not offered (the device did not keep it): then an older version of an opened draft must stay.
    drop: (offered) => { if (offered || !draft) drop(); else ended = true; },
  };

  return sheet(editing ? 'Wunsch bearbeiten' : orWith ? 'Andere Möglichkeit' : 'Neuer Wunsch', (close) => {
    const url = h('input', { type: 'url', inputmode: 'url', maxlength: 2000, value: wish?.url || start.url || '',
      placeholder: 'Link aus dem Shop einfügen', autocomplete: 'off' });
    const title = h('input', { maxlength: 120, value: wish?.title || start.title || '',
      placeholder: 'z. B. Kuschelsocken', autocomplete: 'off' });
    const startPrice = wish?.price || draft?.price || '';
    const price = h('input', { maxlength: 30, value: startPrice, placeholder: 'z. B. 25', autocomplete: 'off' });
    // Currency switch with a live preview; typing $ or € flips the switch by itself.
    let currency = detectCurrency(startPrice) || draft?.currency || 'EUR';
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
      keep();
    };
    price.addEventListener('input', () => {
      const typed = detectCurrency(price.value);
      if (typed && typed !== currency) setCurrency(typed);
      else showPreview();
    });
    showPreview();
    const note = h('textarea', { maxlength: 1000, rows: 3, placeholder: 'Größe, Farbe, was dir wichtig ist …' },
      wish?.note || start.note || '');
    const favorite = h('input', { type: 'checkbox', checked: Boolean(wish?.favorite || draft?.favorite) });
    const keepGroup = groupOf(wish) ? h('input', { type: 'checkbox', checked: true }) : null; // unticked: an ordinary wish again
    const status = h('p', { class: 'autofill-status', 'aria-live': 'polite' });
    // What the shop has told, and what is still missing then. Said again when a picture comes or goes.
    let shopSaid = null; // null: no answer yet, false: nothing, true: something is filled in
    const showAnswer = () => {
      if (shopSaid === null) return;
      const missing = [title.value.trim() ? '' : 'Name', items.length ? '' : 'Bild'].filter(Boolean).join(' und ');
      const filled = items.length ? 'Ausgefüllt. Schau kurz drüber.' : 'Ausgefüllt, aber ohne Bild. Bild bitte unten selbst hinzufügen.';
      const nothing = `Der Shop hat nichts verraten.${missing ? ` ${missing} bitte selbst hinzufügen.` : ''}`;
      const text = shopSaid ? filled : nothing;
      if (status.textContent !== text) status.textContent = text;
      status.className = `autofill-status${shopSaid ? ' done' : ''}`;
    };
    // A personal link must not become a wish: said at once, not looked up, not kept as a draft, not saved.
    const ownLink = h('p', { class: 'own-link', role: 'alert' });
    const holdsOwnLink = () => {
      const found = personal(url.value, title.value, price.value, note.value);
      const text = found ? OWN_LINK_FIX : '';
      if (ownLink.textContent !== text) ownLink.textContent = text;
      return found;
    };
    const thumbs = h('div', { class: 'thumbs' });
    const photoHint = h('p', { class: 'field-hint photo-hint', 'aria-live': 'polite' });
    const fileInput = h('input', { type: 'file', accept: 'image/*', multiple: true, class: 'visually-hidden' });

    current = () => ({
      id: draftId, title: title.value, url: url.value, price: price.value, currency, note: note.value,
      favorite: favorite.checked, orWith: orWith?.id || null,
      autoTitle: lastAutoTitle === sharedName ? '' : lastAutoTitle, looked: Boolean(lookedUp) && lookedUp === url.value.trim(),
      shopImage: items.find((item) => item.shop)?.shop || pendingShop, photos: ownPhotos() || missingPhotos(), attempt,
    });

    const addFiles = (files, shop = null) => {
      for (const file of files) {
        if (items.length >= MAX_IMAGES) {
          toast(`Höchstens ${MAX_IMAGES} Bilder pro Wunsch.`, 'error');
          break;
        }
        if (file && file.size > 0) items.push({ file, shop });
      }
      renderThumbs();
      keep();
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
            keep();
          } }, '×'));
      }));
      const missing = missingPhotos();
      photoHint.textContent = missing
        ? `${plural(missing, 'eigenes Foto ist', 'eigene Fotos sind')} nicht im Entwurf. Bitte neu wählen.` : '';
      showAnswer();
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

    // Only as the first picture, except when it comes back for an opened draft: there it may join photos picked anew.
    const addShopPicture = async (image) => {
      pendingShop = image;
      const file = await fetchImageFile(image).catch(() => null);
      if (ended || pendingShop !== image || !file) return false;
      pendingShop = null;
      if (items.length >= (image === draft?.shopImage ? MAX_IMAGES : 1)) return false;
      addFiles([file], image);
      return true;
    };

    // Shop link -> fill empty fields and fetch the picture.
    const lookup = async () => {
      const link = findUrl(url.value.trim());
      if (!link || link === lastLookup || holdsOwnLink()) return;
      lastLookup = link;
      shopSaid = null;
      if (url.value.trim() !== link) url.value = link;
      status.textContent = 'Hole Name, Preis und Bild aus dem Shop …';
      status.className = 'autofill-status busy';
      const info = await fetchPreview(link).catch(() => null);
      if (ended || link !== lastLookup) return;
      if (!info) {
        shopSaid = false;
        showAnswer();
        return;
      }
      lookedUp = link;
      if (info.title && (!title.value.trim() || title.value === lastAutoTitle)) {
        const next = sharedName && title.value === sharedName
          ? noteAfterShop(prefill.shared, info.title, note.value, prefill.note) : note.value;
        if (next !== null) {
          note.value = next;
          title.value = info.title;
          lastAutoTitle = info.title;
        }
      }
      if (info.price && !price.value.trim()) {
        price.value = info.price;
        price.dispatchEvent(new Event('input'));
      }
      pendingShop = info.image && !items.length ? info.image : null;
      keep();
      if (pendingShop) await addShopPicture(pendingShop);
      if (ended || link !== lastLookup) return;
      shopSaid = Boolean(info.title || info.price || info.image);
      showAnswer();
    };
    url.addEventListener('paste', () => setTimeout(lookup, 0));
    url.addEventListener('change', lookup);
    if (draft?.looked) {
      // Filled in already. Asking again would only bring back what was cleared on purpose, so just fetch the picture.
      lastLookup = findUrl(url.value.trim()) || '';
      const link = lastLookup;
      if (draft.shopImage) addShopPicture(draft.shopImage).then((got) => {
        if (got || ended || link !== lastLookup || items.length || missingPhotos()) return;
        shopSaid = true;
        showAnswer();
      });
    } else if (!editing && start.url) {
      setTimeout(lookup, 0);
    }

    const save = h('button', { class: 'btn primary', type: 'submit' }, editing ? 'Speichern' : 'Hinzufügen');
    const form = h('form', { class: 'stack', novalidate: true },
      orWith ? h('p', { class: 'or-hint' }, `Oder statt „${orWith.title}“. Die anderen sehen: Eins davon reicht.`) : null,
      ownLink,
      field('Link (optional)', url, 'Mit Link füllt die App Name, Preis und Bild selbst aus.'),
      status,
      field('Was wünschst du dir?', title),
      field('Ungefährer Preis (optional)', price),
      h('div', { class: 'choice', role: 'radiogroup', 'aria-label': 'Währung' }, curButtons),
      preview,
      field('Notiz (optional)', note),
      h('label', { class: 'check' }, favorite, h('span', null, '★ Herzenswunsch')),
      keepGroup ? h('label', { class: 'check' }, keepGroup, h('span', null, 'Gehört zu „Eins davon reicht“')) : null,
      h('div', { class: 'field' },
        h('span', { class: 'field-label' }, `Bilder (optional, bis zu ${MAX_IMAGES})`),
        thumbs,
        photoHint,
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

    form.addEventListener('input', () => { holdsOwnLink(); keep(); });
    form.addEventListener('change', keep);

    // The answer to an earlier try may have got lost although the wish arrived: then change that one instead.
    const addOnce = async (fields) => {
      if (attempt) await loadAll();
      const saved = findSaved(attempt, state.wishes, owner);
      if (saved) {
        await actions.updateWish(saved.id, fields);
        return;
      }
      attempt = makeAttempt(fields, state.wishes, owner, current());
      keep();
      await actions.addWish(fields);
    };

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (holdsOwnLink()) {
        ownLink.scrollIntoView({ block: 'center' });
        toast(OWN_LINK_FIX, 'error');
        return;
      }
      const link = url.value.trim() ? (findUrl(url.value.trim()) || url.value.trim()) : null;
      const fields = {
        title: title.value.trim(),
        url: link,
        price: price.value.trim() ? (formatPrice(price.value, currency) || price.value.trim()) : null,
        note: note.value.trim() || null,
        favorite: favorite.checked,
      };
      if (keepGroup && !keepGroup.checked) fields.or_group = null;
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
          item.path = item.path || await uploadImage(item.file, state.me.id); // not again if saving has to be repeated
          paths.push(item.path);
        }
        fields.image_paths = paths;
        fields.image_path = null; // old single-picture column, replaced by image_paths
        if (orWith) {
          // The group as it is now (another device may have made one meanwhile); a wish without one gets one first. Is the
          // other wish gone, this one is an ordinary wish. A repeated try finds the group made by the first one.
          const other = ownOpen(orWith.id);
          if (other) fields.or_group = groupOf(other) || await actions.joinOr([other.id]);
        }
        if (editing) await actions.updateWish(wish.id, fields);
        else await addOnce(fields);
        if (!editing) drop();
        if (removed.length) removeImages(removed).catch(() => {});
        close(true);
        toast(editing ? 'Gespeichert' : orWith ? 'Möglichkeit hinzugefügt' : 'Wunsch hinzugefügt');
      });
    });
    holdsOwnLink();
    if (!draft) keep(); // text from the quick add field or a shared link is safe from the first moment
    return form;
  }, { draft: keeping }).then((result) => {
    const last = current();
    if (!editing && !ended && !isEmpty(last) && contentOf(last) !== (draft && contentOf(draft))) {
      toast('Als Entwurf behalten. Liegt oben in „Meine Wünsche“.');
    }
    ended = true;
    draftsChanged();
    return result;
  });
}
