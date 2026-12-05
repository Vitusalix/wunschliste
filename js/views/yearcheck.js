// "Noch aktuell?" after Christmas (js/yearcheck.js says when): a card on the overview, and a sheet with the own open
// wishes where old ones are ticked and removed in one go. Removing is the same delete_wish as for a single wish, so a
// reserved wish leaves the own list exactly like a free one and stays for whoever gets it, with the usual note.
// Nothing here may hint at which wishes are taken: same rows, same texts, same result for all.
import { t, tn } from '../i18n.js';
import { h, icon, busy, toast, sheet, confirmSheet } from '../ui.js';
import { state, openWishesOf, actions } from '../store.js';
import { pathsOf, wishImage } from '../images.js';
import { sortWishes } from '../listview.js';
import { yearCheckDue, yearCheckDone } from '../yearcheck.js';

const mine = () => sortWishes(openWishesOf(state.me.id));
const done = () => yearCheckDone({ person: state.me.id });

// The card, or null when there is nothing to ask.
export function yearCard() {
  if (!yearCheckDue({ person: state.me.id, wishes: mine().length })) return null;
  const card = h('section', { class: 'card yearcheck', 'aria-labelledby': 'yearcheck-title' },
    h('span', { class: 'tile-icon' }, icon('star')),
    h('div', { class: 'yearcheck-text' },
      h('h2', { class: 'card-title', id: 'yearcheck-title' }, t('Neues Jahr: Sind deine Wünsche noch aktuell?')),
      h('p', { class: 'muted small' }, t('Sortier mit ein paar Tippern aus, was du nicht mehr brauchst. Alles andere bleibt.'))),
    h('div', { class: 'row' },
      h('button', { class: 'btn primary small', type: 'button', onClick: () => openYearCheck() }, t('Durchsehen')),
      h('button', { class: 'btn ghost small', type: 'button', onClick: () => { done(); card.remove(); } }, t('Alles bleibt'))));
  return card;
}

const label = (n) => (n ? tn(n, '{n} Wunsch entfernen', '{n} Wünsche entfernen') : t('Alles bleibt'));

export function openYearCheck() {
  const wishes = mine();
  return sheet(t('Noch aktuell?'), (close) => {
    const rows = wishes.map((wish) => ({
      wish,
      box: h('input', { type: 'checkbox', 'aria-label': t('{title} kann weg', { title: wish.title }) }),
    }));
    const picked = () => rows.filter((r) => r.box.checked).map((r) => r.wish);
    const go = h('button', { class: 'btn primary', type: 'submit' }, label(0));
    const update = () => {
      const n = picked().length;
      go.textContent = label(n);
      go.className = `btn ${n ? 'danger' : 'primary'}`;
    };
    for (const r of rows) r.box.addEventListener('input', update);

    const form = h('form', { class: 'stack', novalidate: true },
      h('p', null, t('Tipp an, was weg kann. Der Rest bleibt, wie er ist.')),
      h('div', { class: 'yearcheck-list' }, rows.map((r) => h('label', { class: 'check yearcheck-row' }, r.box,
        pathsOf(r.wish).length ? wishImage(pathsOf(r.wish)[0], 'yearcheck-pic') : h('span', { class: 'yearcheck-pic' }, icon('gift')),
        h('span', { class: 'yearcheck-name' }, r.wish.title)))),
      h('div', { class: 'row end' }, go));

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const away = picked();
      if (!away.length) { done(); close(true); toast(t('Alles bleibt. Frohes neues Jahr!')); return; }
      const ok = await confirmSheet(tn(away.length, '{n} Wunsch entfernen?', '{n} Wünsche entfernen?'),
        t('Sie sind dann von deiner Liste weg. Das lässt sich nicht rückgängig machen.'), t('Ja, entfernen'), true, true);
      if (!ok) return;
      done(); // before removing: the reload draws the overview again, and the card must be gone by then
      busy(go, async () => {
        const failed = await actions.deleteWishes(away.map((w) => w.id));
        close(true);
        toast(failed
          ? tn(away.length - failed, '{n} Wunsch entfernt, {failed} ging nicht. Schau bitte nochmal in deine Liste.',
            '{n} Wünsche entfernt, {failed} ging nicht. Schau bitte nochmal in deine Liste.', { failed })
          : tn(away.length, '{n} Wunsch entfernt. Frohes neues Jahr!', '{n} Wünsche entfernt. Frohes neues Jahr!'),
        failed ? 'error' : undefined);
      });
    });
    return form;
  });
}
