// Take over an existing list (Google Docs, Word, notes): paste text or pick a .docx/.txt file,
// check the preview, add all at once. Links get name, price and picture filled in afterwards.
import { h, sheet, busy, toast, hostOf } from '../ui.js';
import { t, tn, lang } from '../i18n.js';
import { state, actions, loadAll } from '../store.js';
import { uploadImage } from '../images.js';
import { fetchPreview, fetchImageFile, findUrl } from '../preview.js';
import { docxLines, htmlLines } from '../docx.js';
import { readList, missingLines } from '../importlist.js';
import { knownIds, arrivedWishes } from '../once.js';
import { ownWishes, markKnown, knownSummary } from '../already.js';
import { personal, OWN_LINK } from '../ownlink.js';
import { prepare, checkAnswer } from '../aisort.js';
import { askAi, aiMessage } from '../aisortcall.js';
import { showAi } from '../aisortview.js';
import { aiPrompt, copyPrompt } from '../aiprompt.js';

// Lines -> what becomes of them, see js/importlist.js. mine: the own wishes, see js/already.js.
export function parseLines(lines, mine = []) {
  const items = readList(lines, findUrl).map((item) => (personal(item.title, item.url, item.price, item.note)
    ? { ...item, checked: false, problem: OWN_LINK } : item));
  return markKnown(items, mine, { first: true });
}

function linkText({ url, title }) {
  if (!url) return null;
  return title ? hostOf(url) : t('Name wird im Shop gesucht');
}

// start: a list somebody shared to the app. It only fills the field, nothing is added or sent by itself.
export function openImport(start = '') {
  let items = [];
  let chosenOf = null; // set while the list shows what the AI sorted: gives its ticked entries
  let turn = 0; // counts every new text, so that a late answer of the AI does not replace newer input
  let adding = false; // a tap may come before the answer of the server
  let frozen = false; // after the first try to add nothing may be reworded: it would be added a second time
  let before = null; // the own wishes before the first try: what has arrived since must not count as "there already"
  const mine = () => before || ownWishes(state.wishes, state.me.id);
  sheet(t('Liste übernehmen'), (close) => {
    const text = h('textarea', { rows: 6, class: 'import-text',
      placeholder: t('Hier deine Liste einfügen: ein Wunsch pro Zeile, Links dürfen dabei sein.') });
    const fileInput = h('input', { type: 'file', class: 'visually-hidden',
      accept: '.docx,.txt,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    const list = h('ul', { class: 'import-list' });
    const add = h('button', { class: 'btn primary', type: 'button', disabled: true }, t('Hinzufügen'));

    const status = h('p', { class: 'autofill-status import-ai-status', role: 'status' });
    const aiButton = h('button', { class: 'btn ghost small', type: 'button', disabled: true }, t('Mit KI sortieren'));
    const say = (message, kind = '') => { if (status.textContent !== message) status.textContent = message; status.className = `autofill-status import-ai-status ${kind}`; };

    const show = (lines) => {
      turn += 1;
      chosenOf = null;
      list.classList.remove('ai');
      items = parseLines(lines, mine());
      const summary = knownSummary(items);
      say(summary && t('Davon {summary}.', { summary }));
      list.replaceChildren(...items.map((item) => {
        // What does not fit cannot be added: shortening it without asking would lose a part of the wish.
        const box = h('input', { type: 'checkbox', checked: item.checked, disabled: Boolean(item.problem) });
        box.addEventListener('change', () => { item.checked = box.checked; update(); });
        return h('li', null, h('label', { class: 'check' }, box,
          h('span', { class: 'grow' },
            h('span', null, item.title || hostOf(item.url) || t('Link')),
            h('span', { class: 'muted small' }, [item.price, linkText(item), item.why].filter(Boolean).join(' · ')),
            item.known ? h('span', { class: 'import-known' }, item.known.text) : null,
            item.note ? h('span', { class: 'import-note' }, item.note) : null,
            item.problem ? h('span', { class: 'import-problem' }, t(item.problem)) : null)));
      }));
      update();
    };
    const picked = () => (chosenOf ? chosenOf() : items.filter((i) => i.checked));
    const update = () => {
      const n = picked().length;
      add.disabled = adding || n === 0;
      aiButton.disabled = frozen || !text.value.trim();
      add.textContent = tn(n, '1 Wunsch hinzufügen', '{n} Wünsche hinzufügen');
    };

    text.addEventListener('paste', (event) => {
      const html = event.clipboardData?.getData('text/html');
      if (!html) return;
      const rich = htmlLines(html);
      if (!rich.length) return;
      event.preventDefault();
      // Rich text has the links, plain text has every word: what only the plain one knows is put at the end.
      const lines = [...rich, ...missingLines(event.clipboardData.getData('text/plain') || '', rich)];
      const before = text.value.slice(0, text.selectionStart); // a second part must not push out the first one
      text.setRangeText(`${before && !before.endsWith('\n') ? '\n' : ''}${lines.join('\n')}\n`, text.selectionStart, text.selectionEnd, 'end');
      show(text.value.split('\n'));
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
        toast(t('Diese Datei kann ich nicht lesen. Bitte .docx oder .txt, oder den Text kopieren und einfügen.'), 'error');
      }
    });

    // The text goes out only here, on a tap. Whatever goes wrong, the list below stays as it is.
    aiButton.addEventListener('click', async () => {
      const prepared = prepare(text.value.split(/\r?\n/), findUrl);
      const run = turn;
      aiButton.disabled = true;
      say(t('Claude liest deine Liste …'), 'busy');
      const reply = await askAi(prepared);
      if (run !== turn || frozen || !list.isConnected) return;
      let result = null;
      let problem = reply.error || null;
      if (!problem) {
        try { result = checkAnswer(reply.answer, prepared, mine()); } catch { problem = 'bad_answer'; }
        if (result && !result.items.length) problem = 'empty';
      }
      if (problem) say(aiMessage(problem));
      else {
        list.classList.add('ai');
        chosenOf = showAi(list, result, prepared, update, mine());
        const summary = knownSummary(result.items);
        say(summary
          ? tn(result.items.length, '{n} Wunsch erkannt, davon {summary}. Bitte kurz prüfen.', '{n} Wünsche erkannt, davon {summary}. Bitte kurz prüfen.', { summary })
          : tn(result.items.length, '{n} Wunsch erkannt. Bitte kurz prüfen.', '{n} Wünsche erkannt. Bitte kurz prüfen.'), 'done');
      }
      update();
    });

    const freeze = () => {
      frozen = true;
      aiButton.disabled = true;
      list.querySelectorAll('input[type="text"], textarea, button').forEach((el) => { el.disabled = true; });
    };
    let known = null; // set by the first try; a second one only adds what has not arrived yet
    const addAll = async () => {
      const chosen = picked();
      freeze();
      const rows = chosen.map((i) => ({ title: i.title || hostOf(i.url) || t('Wunsch'), url: i.url, price: i.price, note: i.note || null }));
      if (known) await loadAll();
      else {
        before = mine();
        known = knownIds(state.wishes, state.me.id);
      }
      const arrived = arrivedWishes(rows, known, state.wishes, state.me.id);
      const missing = rows.filter((_, i) => !arrived[i]);
      const added = missing.length ? await actions.addWishes(missing) : [];
      const created = arrived.map((wish) => wish || added.shift());
      close(true);
      toast(tn(created.length, '{n} Wunsch übernommen', '{n} Wünsche übernommen'));
      enrich(created, chosen);
    };
    add.addEventListener('click', async () => {
      if (adding) return;
      adding = true;
      try { await busy(add, addAll); } finally { adding = false; update(); }
    });

    // After the sheet is up, so that closing it asks before a shared text is thrown away.
    if (start) queueMicrotask(() => { text.value = start; show(text.value.split('\n')); });

    return h('div', { class: 'stack' },
      h('p', { class: 'muted' }, t('In Google Docs, Word oder deiner Notiz-App: alles markieren, kopieren und hier einfügen. Oder die Datei direkt wählen (.docx oder .txt).')),
      ownAi(),
      text,
      h('div', { class: 'row wrap' },
        h('button', { class: 'btn ghost small', type: 'button', onClick: () => fileInput.click() }, t('Datei wählen')),
        aiButton, fileInput),
      h('p', { class: 'muted small import-ai-info' }, t('Wirre Liste, zum Beispiel aus WhatsApp? Die KI sortiert sie. Beim Tippen auf „Mit KI sortieren“ geht der Text (ohne Link-Adressen) an Claude von Anthropic in den USA. Dort wird er bis zu 30 Tage gespeichert, bei Verdacht auf Missbrauch länger.')),
      status,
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
  toast(tn(jobs.length, 'Hole Infos zu {n} Link …', 'Hole Infos zu {n} Links …'));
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
  toast(tn(done, 'Fertig: {n} Link ausgefüllt', 'Fertig: {n} Links ausgefüllt'));
}

// "Vorlage für deine KI": a text for one's own assistant, so that its list fits here (js/aiprompt.js).
function ownAi() {
  const prompt = aiPrompt(state.me?.lang || lang());
  const button = h('button', { class: 'btn ghost small', type: 'button' }, t('Vorlage für deine KI'));
  button.addEventListener('click', async () => {
    if (await copyPrompt(prompt)) button.textContent = t('Vorlage ist kopiert ✓');
    else toast(t('Kopieren ging nicht. Unter „Vorlage ansehen“ kannst du sie selbst markieren und kopieren.'), 'error');
  });
  return h('div', { class: 'stack import-own-ai' },
    h('p', { class: 'muted small' }, t('Wünsche mit deiner eigenen KI sammeln (ChatGPT, Gemini, Claude …)? 1. Vorlage kopieren. 2. In deine KI einfügen und ihre Fragen beantworten. 3. Die fertige Liste hier einfügen. Gib der KI nur, was sie für die Wünsche braucht: keine Adresse und nie deinen persönlichen Link zu dieser App.')),
    h('div', { class: 'row wrap' }, button),
    h('details', null, h('summary', { class: 'muted small' }, t('Vorlage ansehen')),
      h('textarea', { rows: 8, readonly: true, class: 'import-text', value: prompt })));
}
