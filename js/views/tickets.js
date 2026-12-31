// Admin: the feedback tickets with status and a short answer to the person, and the errors the app reported by itself (021).
// Tickets show who wrote them, so that an answer can reach the person; errors show nobody.
import { t, tn, locale } from '../i18n.js';
import { h, sheet, field, busy, toast, relTime } from '../ui.js';
import { KINDS, STATUS, PAGES, adminTickets, adminErrors, setTicket, setError, newTickets, countNew, showNewTickets, newTicketsText,
  adminDotLabel } from '../feedback.js';

const OPEN = new Set(['new', 'doing']);
const day = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
const statusSelect = (value) => h('select', null, Object.entries(STATUS).map(([key, label]) =>
  h('option', { value: key, selected: key === value }, t(label))));

function editTicket(ticket, reload) {
  return sheet(t('Rückmeldung bearbeiten'), (close) => {
    const status = statusSelect(ticket.status);
    const answer = h('textarea', { rows: 4, maxlength: 1000, placeholder: t('Kurze Antwort, die die Person in der App sieht') });
    answer.value = ticket.answer || '';
    const save = h('button', { class: 'btn primary', type: 'submit' }, t('Speichern'));
    return h('form', { class: 'stack', onSubmit: (event) => {
      event.preventDefault();
      busy(save, async () => {
        await setTicket(ticket.id, status.value, answer.value);
        toast(t('Gespeichert'));
        close(true);
        reload();
      });
    } },
    h('p', { class: 'ticket-body' }, ticket.body),
    field(t('Status'), status),
    field(t('Antwort'), answer, t('Die Person sieht Status und Antwort unter „So funktioniert’s“.')),
    h('div', { class: 'row end' }, save));
  });
}

function ticketRow(ticket, reload) {
  const meta = [t(PAGES[ticket.page] || PAGES.other), ticket.device, ticket.app_version, ticket.lang].filter(Boolean).join(' · ');
  return h('li', { class: 'card ticket' },
    h('div', { class: 'ticket-head' },
      h('span', { class: 'pill small' }, t(KINDS[ticket.kind] || KINDS.bug)),
      h('span', { class: `pill small ticket-status s-${ticket.status}` }, t(STATUS[ticket.status] || STATUS.new)),
      h('strong', null, ticket.person_name),
      h('span', { class: 'muted small' }, relTime(ticket.created_at))),
    h('p', { class: 'ticket-body' }, ticket.body),
    h('p', { class: 'muted small' }, meta),
    ticket.answer ? h('p', { class: 'ticket-answer' }, h('strong', null, t('Antwort: ')), ticket.answer) : null,
    h('button', { class: 'btn ghost small', type: 'button', onClick: () => editTicket(ticket, reload) }, t('Status und Antwort')));
}

function errorRow(error) {
  const status = statusSelect(error.status);
  status.setAttribute('aria-label', t('Status'));
  status.addEventListener('change', () => busy(status, async () => {
    await setError(error.id, status.value);
    toast(t('Gespeichert'));
  }));
  const when = error.first_day === error.last_day ? day(error.last_day) : `${day(error.first_day)} – ${day(error.last_day)}`;
  return h('li', { class: 'card ticket' },
    h('div', { class: 'ticket-head' },
      h('span', { class: 'pill small' }, `${error.count}×`),
      h('code', { class: 'ticket-place' }, error.place)),
    error.message ? h('p', { class: 'ticket-body' }, error.message) : null,
    h('p', { class: 'muted small' }, [when, tn(error.devices, '{n} Gerät', '{n} Geräte'), error.app_version,
      error.page ? t(PAGES[error.page] || PAGES.other) : null, error.device].filter(Boolean).join(' · ')),
    status);
}

// Open ones first; done and dropped folded away below.
function split(items, row) {
  const open = items.filter((x) => OPEN.has(x.status));
  const closed = items.filter((x) => !OPEN.has(x.status));
  return [
    open.length ? h('ul', { class: 'cards' }, open.map(row)) : h('p', { class: 'muted' }, t('Nichts offen.')),
    closed.length ? h('details', { class: 'gifted' }, h('summary', null, t('Erledigt und verworfen ({n})', { n: closed.length })),
      h('ul', { class: 'cards' }, closed.map(row))) : null,
  ].filter(Boolean); // replaceChildren would write "null"
}

// At the top of "Verwaltung": how many are new, and a jump down to them (the section is the last one).
export function ticketsHint() {
  return h('button', { class: 'card tickets-hint', type: 'button', hidden: !newTickets(), onClick: jumpToTickets },
    h('span', { class: 'badge dot', 'aria-hidden': 'true' }), h('span', { class: 'tickets-hint-text' }, newTicketsText(newTickets())),
    h('span', { class: 'tickets-hint-arrow', 'aria-hidden': 'true' }, '↓'));
}
export function jumpToTickets() {
  document.getElementById('tickets')?.scrollIntoView({ block: 'start' });
}

export function ticketsSection() {
  const tickets = h('div', { class: 'stack' }, h('p', { class: 'muted' }, t('Lädt …')));
  const errors = h('div', { class: 'stack' });
  const reload = async () => {
    try {
      const [list, errs] = await Promise.all([adminTickets(), adminErrors()]);
      tickets.replaceChildren(...split(list, (x) => ticketRow(x, reload)));
      showNewTickets(countNew(list)); // the red dot at "Verwaltung" follows a changed status at once
      errors.replaceChildren(...split(errs, errorRow));
    } catch (e) {
      console.warn('tickets', e);
      tickets.replaceChildren(h('p', { class: 'muted' }, t('Konnte die Rückmeldungen nicht laden.')));
    }
  };
  reload();
  return h('section', { class: 'group stack', id: 'tickets' },
    h('h2', null, t('Rückmeldungen'), ' ', h('span', { class: 'badge dot admin-dot', hidden: !newTickets() }, h('span', { class: 'visually-hidden' }, adminDotLabel()))),
    h('p', { class: 'muted' }, t('Was die anderen unter „So funktioniert’s“ schreiben. Status und Antwort sehen sie dort.')),
    tickets,
    h('h2', null, t('Automatische Fehlermeldungen')),
    h('p', { class: 'muted' }, t('Fehler, die die App von selbst meldet, ohne Inhalte. Gleiche Fehler sind zusammengefasst.')),
    errors);
}
