// "Termine": the events of the own circles (birthday, Christmas) for everybody; the admins add and change them here.
// Below that the own mail address, which nobody else can see.
import { h, icon, sheet, confirmSheet, field, busy, toast, plural } from '../ui.js';
import { state, nameOf, circlesOf, person } from '../store.js';
import { loadEvents, saveEvent, deleteEvent, announceEvent } from '../mail.js';
import { describe, sortEvents, parseDate, todayIso } from '../events.js';
import { mailCard } from './mailcard.js';

let events = null; // null until loaded
let loading = false;

async function reload(redraw) {
  if (loading) return;
  loading = true;
  try {
    events = await loadEvents();
  } catch (error) {
    console.warn('events not loaded', error);
    events = events ?? [];
    toast('Termine konnten nicht geladen werden.', 'error');
  } finally {
    loading = false;
  }
  redraw();
}

export function renderTermine(redraw) {
  if (events === null) reload(redraw);
  const today = todayIso();
  const mine = state.me.is_admin ? circlesOf(state.me.id) : [];
  const several = state.circles.length > 1;
  return h('div', { class: 'page' },
    h('header', { class: 'page-head' },
      h('a', { class: 'back', href: '#/' }, icon('back'), 'Übersicht'),
      h('h1', null, 'Termine')),
    h('section', { class: 'group' },
      events === null
        ? h('p', { class: 'muted' }, 'Lädt …')
        : events.length
          ? h('ul', { class: 'cards' }, sortEvents(events, today).map((e) => eventRow(e, today, mine, several, redraw)))
          : h('div', { class: 'empty' }, h('p', { class: 'empty-title' }, 'Noch keine Termine'),
            h('p', null, mine.length ? 'Leg Geburtstage und Feste an. Alle in der Gruppe sehen sie hier.'
              : 'Geburtstage und Feste, die die Verwaltung anlegt, stehen hier.')),
      mine.length ? h('div', { class: 'row' },
        h('button', { class: 'btn primary small', type: 'button', onClick: () => edit(null, mine, redraw) }, icon('plus'), 'Termin anlegen'))
        : null),
    mailCard(redraw));
}

function eventRow(e, today, mine, several, redraw) {
  const d = describe(e, today);
  const about = e.person_id ? (person(e.person_id) ? nameOf(e.person_id) : null) : null;
  const details = [d.date, d.when, about ? `für ${about}` : null, d.turns ? `wird ${d.turns}` : null,
    several ? state.circles.find((c) => c.id === e.circle_id)?.name : null].filter(Boolean).join(' · ');
  const content = [h('span', { class: 'grow' }, h('span', { class: 'card-title' }, e.title), h('span', { class: 'muted small' }, details))];
  const canEdit = mine.some((c) => c.id === e.circle_id);
  return h('li', null, canEdit
    ? h('button', { class: 'card person-card', type: 'button', onClick: () => edit(e, mine, redraw) }, ...content, h('span', { class: 'chev' }, '›'))
    : h('div', { class: 'card person-card' }, ...content));
}

function membersOf(circleId) {
  const ids = state.members.filter((m) => m.circle_id === circleId).map((m) => m.person_id);
  return state.persons.filter((p) => ids.includes(p.id));
}

function edit(e, mine, redraw) {
  sheet(e ? 'Termin ändern' : 'Neuer Termin', (close) => {
    const title = h('input', { type: 'text', maxlength: 60, value: e?.title ?? '', placeholder: 'z. B. Geburtstag, Weihnachten' });
    const date = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: '24.12. oder 24.12.1990',
      value: e ? `${e.day}.${e.month}.${e.year ?? ''}` : '' });
    const circle = h('select', { disabled: Boolean(e) || mine.length < 2 },
      mine.map((c) => h('option', { value: c.id, selected: (e?.circle_id ?? mine[0].id) === c.id }, c.name)));
    const who = h('select', null);
    const fillWho = () => who.replaceChildren(h('option', { value: '' }, 'niemand Bestimmtes'),
      ...membersOf(circle.value).map((p) => h('option', { value: p.id, selected: e?.person_id === p.id }, p.display_name)));
    fillWho();
    circle.addEventListener('change', fillWho);
    const save = h('button', { class: 'btn primary', type: 'submit' }, 'Speichern');
    const submit = async (event) => {
      event.preventDefault();
      const when = parseDate(date.value);
      if (!title.value.trim()) { toast('Wie heißt der Termin?', 'error'); return; }
      if (!when) { toast('Das Datum bitte so: 24.12. oder 24.12.1990', 'error'); return; }
      const id = await busy(save, () => saveEvent({ id: e?.id, circle_id: circle.value, title: title.value, ...when,
        person_id: who.value || null }));
      if (!id) return;
      close(true);
      await reload(redraw);
      if (!e) announce(id, who.value || null);
    };
    const remove = async () => {
      if (!(await confirmSheet('Termin löschen?', `„${e.title}“ verschwindet für alle. Erinnerungen gibt es dann keine mehr.`, 'Löschen', true, true))) return;
      const done = await busy(null, async () => { await deleteEvent(e.id); return true; });
      if (!done) return;
      close(true);
      await reload(redraw);
    };
    return h('form', { class: 'stack', onSubmit: submit },
      field('Was?', title),
      field('Wann?', date, 'Jedes Jahr an diesem Tag. Mit Jahr (z. B. Geburtsjahr) zeigt die App das Alter.'),
      mine.length > 1 ? field('Für welche Gruppe?', circle) : null,
      field('Um wen geht es?', who, 'Diese Person bekommt keine Mail und keine Erinnerung dazu.'),
      h('div', { class: 'row end' }, e ? h('button', { class: 'btn danger-ghost', type: 'button', onClick: remove }, 'Löschen') : null, save));
  });
}

async function announce(id, about) {
  const text = 'Alle in der Gruppe mit bestätigter Mail-Adresse bekommen eine kurze Mail: „Neues Ereignis, schau in die App.“ '
    + `Was es ist, steht nicht darin.${about ? ` ${nameOf(about)} bekommt keine.` : ''}`;
  if (!(await confirmSheet('Gruppe per Mail Bescheid sagen?', text, 'Mail senden'))) return;
  const result = await busy(null, () => announceEvent(id));
  if (!result) return;
  toast(result.sent ? `${plural(result.sent, 'Mail', 'Mails')} verschickt` : 'Noch hat niemand eine Mail-Adresse bestätigt.');
}
