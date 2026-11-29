// Take over an existing list (Google Docs, Word, notes): paste text or pick a .docx/.txt file,
// check the preview, add all at once. Links get name, price and picture filled in afterwards.
import { h, sheet, busy, toast, hostOf, plural } from '../ui.js';
import { state, actions, loadAll } from '../store.js';
import { uploadImage } from '../images.js';
import { fetchPreview, fetchImageFile, findUrl } from '../preview.js';
import { docxLines, htmlLines } from '../docx.js';
import { extractPrice, tidyTitle } from '../importprice.js';
import { knownIds, arrivedWishes } from '../once.js';

const BULLET = /^\s*(?:[-–—•*·▪●○◦☐☑✓✔]+|\d{1,3}[.)]|[a-z][.)])\s+/i;
// Lines like "Meine Wunschliste 2026" or "Bücher:" are probably headings, not wishes.
const HEADING = /wunsch\s*liste|wunschzettel|^weihnachten\b|:$/i;

function unwrapGoogle(url) {
  try {
    const parsed = new URL(url);
    if (/(^|\.)google\.[a-z.]+$/.test(parsed.hostname) && parsed.pathname === '/url') return parsed.searchParams.get('q') || url;
  } catch { /* keep as is */ }
  return url;
}

// Lines -> [{ title, url, price }]. A line with only a link belongs to the line before it.
export function parseLines(lines) {
  const items = [];
  for (const raw of lines) {
    const bulleted = BULLET.test(raw);
    let line = raw.replace(BULLET, '').trim();
    if (line.length < 2) continue;
    const found = findUrl(line);
    const url = found ? unwrapGoogle(found) : null;
    if (found) {
      line = line.replace(found, ' ').replace(found.replace(/^https?:\/\//, ''), ' ').replace(/https?:\/\/\S+/g, ' ');
    }
    const { price, rest } = extractPrice(line);
    const title = tidyTitle(rest);
    const last = items[items.length - 1];
    if (!title && url && !bulleted && last && !last.url) {
      last.url = url;
      last.heading = false; // "Kuscheldecke:" with its link in the next line is a wish
      continue;
    }
    if (!title && !url) continue;
    // Tested on the untidied line: the title has lost the ":" that marks a heading.
    items.push({ title: title.slice(0, 120), url, price, heading: !url && !price && HEADING.test(line.trim()) });
  }
  return items;
}

export function openImport() {
  let items = [];
  sheet('Liste übernehmen', (close) => {
    const text = h('textarea', { rows: 6, class: 'import-text',
      placeholder: 'Hier deine Liste einfügen: ein Wunsch pro Zeile, Links dürfen dabei sein.' });
    const fileInput = h('input', { type: 'file', class: 'visually-hidden',
      accept: '.docx,.txt,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    const list = h('ul', { class: 'import-list' });
    const add = h('button', { class: 'btn primary', type: 'button', disabled: true }, 'Hinzufügen');

    const show = (lines) => {
      items = parseLines(lines).map((item) => ({ ...item, checked: !item.heading }));
      list.replaceChildren(...items.map((item) => {
        const box = h('input', { type: 'checkbox', checked: item.checked });
        box.addEventListener('change', () => { item.checked = box.checked; update(); });
        return h('li', null, h('label', { class: 'check' }, box,
          h('span', { class: 'grow' },
            h('span', null, item.title || hostOf(item.url) || 'Link'),
            h('span', { class: 'muted small' }, [item.price, item.url ? hostOf(item.url) : null].filter(Boolean).join(' · ')))));
      }));
      update();
    };
    const update = () => {
      const n = items.filter((i) => i.checked).length;
      add.disabled = n === 0;
      add.textContent = n === 1 ? '1 Wunsch hinzufügen' : `${n} Wünsche hinzufügen`;
    };

    text.addEventListener('paste', (event) => {
      const html = event.clipboardData?.getData('text/html');
      if (!html) return;
      const lines = htmlLines(html);
      if (!lines.length) return;
      event.preventDefault();
      text.value = lines.join('\n');
      show(lines);
    });
    text.addEventListener('input', () => show(text.value.split(/\r?\n/)));
    fileInput.addEventListener('change', async () => {
      const file = fileInput.files?.[0];
      fileInput.value = '';
      if (!file) return;
      try {
        const lines = /\.docx$/i.test(file.name) ? await docxLines(file) : (await file.text()).split(/\r?\n/);
        text.value = lines.join('\n');
        show(lines);
      } catch {
        toast('Diese Datei kann ich nicht lesen. Bitte .docx oder .txt, oder den Text kopieren und einfügen.', 'error');
      }
    });

    let known = null; // set by the first try; a second one only adds what has not arrived yet
    add.addEventListener('click', () => busy(add, async () => {
      const chosen = items.filter((i) => i.checked);
      const rows = chosen.map((i) => ({ title: i.title || hostOf(i.url) || 'Wunsch', url: i.url, price: i.price }));
      if (known) await loadAll();
      else known = knownIds(state.wishes, state.me.id);
      const arrived = arrivedWishes(rows, known, state.wishes, state.me.id);
      const missing = rows.filter((_, i) => !arrived[i]);
      const added = missing.length ? await actions.addWishes(missing) : [];
      const created = arrived.map((wish) => wish || added.shift());
      close(true);
      toast(`${plural(created.length, 'Wunsch', 'Wünsche')} übernommen`);
      enrich(created, chosen);
    }));

    return h('div', { class: 'stack' },
      h('p', { class: 'muted' }, 'In Google Docs oder Word: alles markieren, kopieren und hier einfügen. '
        + 'Oder die Datei direkt wählen (.docx oder .txt).'),
      text,
      h('div', { class: 'row wrap' },
        h('button', { class: 'btn ghost small', type: 'button', onClick: () => fileInput.click() }, 'Datei wählen'),
        fileInput),
      list,
      h('div', { class: 'row end' }, add));
  });
}

// After import: fetch name, price and picture for wishes with a link (3 at a time, in the background).
async function enrich(created, chosen) {
  const jobs = created
    .map((wish, index) => ({ wish, hadTitle: Boolean(chosen[index]?.title) }))
    .filter(({ wish }) => wish.url);
  if (!jobs.length) return;
  let done = 0;
  toast(`Hole Infos zu ${jobs.length} Links …`);
  const worker = async () => {
    while (jobs.length) {
      const { wish, hadTitle } = jobs.shift();
      try {
        const info = await fetchPreview(wish.url);
        if (info) {
          const fields = {};
          if (info.title && !hadTitle) fields.title = info.title;
          if (info.price && !wish.price) fields.price = info.price;
          if (info.image) {
            const file = await fetchImageFile(info.image);
            if (file) fields.image_paths = [await uploadImage(file, state.me.id)];
          }
          if (Object.keys(fields).length) await actions.updateWish(wish.id, fields);
        }
      } catch (error) {
        console.warn('enrich failed', error);
      }
      done += 1;
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  toast(done === 1 ? 'Fertig: 1 Link ausgefüllt' : `Fertig: ${done} Links ausgefüllt`);
}
