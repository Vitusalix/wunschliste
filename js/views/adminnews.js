// Admin: news to everyone (026). Write one (with a push if wanted), change or delete it. Everybody who has the app
// sees a new one as a banner on the overview and all of them under "?" (js/views/news.js). Nobody answers.
import { t } from '../i18n.js';
import { h, icon, busy, toast, sheet, confirmSheet, field, relTime } from '../ui.js';
import { state, nameOf, canNews, actions } from '../store.js';
import { notifyNews } from '../push.js';
import { markNewsSeen } from './news.js';

// The text as written, also for a note of another admin that is shown translated here.
const written = (item) => item.tr_original?.body ?? item.body;

export function newsSection() {
  if (!canNews()) return null;
  const box = h('textarea', { rows: 4, maxlength: 2000, placeholder: t('Was gibt es Neues? Zum Beispiel: Im Chat steht jetzt, wer was geschrieben hat.') });
  const push = h('input', { type: 'checkbox' });
  const send = h('button', { class: 'btn primary', type: 'submit' }, icon('send'), t('An alle schicken'));
  const form = h('form', { class: 'card stack' },
    field(t('Neuigkeit an alle'), box, t('Alle sehen sie beim nächsten Öffnen oben auf der Übersicht, bis sie sie wegtippen, und später unter „Neuigkeiten“. Antworten geht nicht.')),
    h('label', { class: 'check' }, push, h('span', null, t('Auch als Push-Nachricht'))),
    h('p', { class: 'muted small' }, t('Die Push-Nachricht sagt nur „Neuigkeit von …“, der Text steht nicht darin.')),
    h('div', { class: 'row end' }, send));
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const body = box.value.trim();
    if (!body) { box.focus(); return; }
    const ok = await confirmSheet(t('An alle schicken?'), push.checked
      ? t('Alle sehen die Neuigkeit beim nächsten Öffnen und bekommen eine Push-Nachricht.')
      : t('Alle sehen die Neuigkeit beim nächsten Öffnen.'), t('Schicken'));
    if (!ok) return;
    busy(send, async () => {
      const id = await actions.saveNews(body);
      if (push.checked && id) notifyNews(id);
      markNewsSeen(); // my own note is no banner for me
      box.value = '';
      push.checked = false;
      toast(t('Neuigkeit verschickt'));
    });
  });
  return h('section', { class: 'group stack' },
    h('h2', null, t('Neuigkeiten')),
    form,
    state.news.length ? h('ul', { class: 'cards' }, state.news.map(newsRow)) : null);
}

function newsRow(item) {
  return h('li', { class: 'card stack' },
    h('div', { class: 'news-meta' }, t('{name} · {when}', { name: nameOf(item.author_id), when: relTime(item.created_at) })),
    h('p', { class: 'news-body' }, written(item)),
    h('div', { class: 'row wrap' },
      h('button', { class: 'btn ghost small', type: 'button', onClick: () => editNews(item) }, icon('pen'), t('Bearbeiten')),
      h('button', { class: 'btn danger-ghost small', type: 'button', onClick: async () => {
        if (!(await confirmSheet(t('Neuigkeit löschen?'), t('Sie verschwindet bei allen, auch unter „Neuigkeiten“.'), t('Löschen'), true))) return;
        busy(null, async () => {
          await actions.deleteNews(item.id);
          toast(t('Neuigkeit gelöscht'));
        });
      } }, t('Löschen'))));
}

// A change shows no new banner and sends no push: it only corrects what is there.
function editNews(item) {
  sheet(t('Neuigkeit bearbeiten'), (close) => {
    const box = h('textarea', { rows: 6, maxlength: 2000, value: written(item) });
    const save = h('button', { class: 'btn primary', type: 'submit' }, t('Speichern'));
    const form = h('form', { class: 'stack' }, field(t('Neuigkeit'), box,
      t('Wer sie schon weggetippt hat, sieht sie nicht noch einmal als Banner.')), h('div', { class: 'row end' }, save));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const body = box.value.trim();
      if (!body) { box.focus(); return; }
      busy(save, async () => {
        await actions.saveNews(body, item.id);
        close(true);
        toast(t('Gespeichert'));
      });
    });
    return form;
  });
}
