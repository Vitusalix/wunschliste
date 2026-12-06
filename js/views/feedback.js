// "Feedback geben" and "Meine Rückmeldungen" on the help page (021). The form says plainly what goes along and asks not to
// write about gifts: the admins read every ticket, and they may be the ones the gifts are for.
import { t } from '../i18n.js';
import { h, icon, sheet, field, busy, toast, relTime } from '../ui.js';
import { KINDS, STATUS, PAGES, feedbackContext, sendFeedback, myFeedback, feedbackNews, markSeen } from '../feedback.js';

export function openFeedback(onSent) {
  return sheet(t('Feedback geben'), (close) => {
    const ctx = feedbackContext();
    const kinds = h('div', { class: 'kind-pick', role: 'radiogroup', 'aria-label': t('Art') },
      Object.entries(KINDS).map(([value, label], i) => h('label', { class: 'kind-option' },
        h('input', { type: 'radio', name: 'feedback-kind', value, checked: i === 0 }), h('span', null, t(label)))));
    const text = h('textarea', { rows: 6, maxlength: 2000, required: true, placeholder: t('Was ist passiert, was stört dich, was wünschst du dir?') });
    const sendButton = h('button', { class: 'btn primary wide', type: 'submit' }, icon('send'), t('Abschicken'));
    const submit = (event) => {
      event.preventDefault();
      const kind = kinds.querySelector('input:checked')?.value || 'bug';
      if (!text.value.trim()) { text.focus(); return; }
      busy(sendButton, async () => {
        try {
          await sendFeedback(kind, text.value.trim());
        } catch (error) {
          if (/too many/.test(error?.message)) { toast(t('Für heute sind es genug Rückmeldungen. Morgen geht es wieder.'), 'error'); return; }
          throw error;
        }
        toast(t('Danke! Deine Rückmeldung ist angekommen.'));
        close(true);
        onSent?.();
      });
    };
    return h('form', { class: 'stack', onSubmit: submit },
      kinds,
      h('p', { class: 'secret-note' }, icon('lock'),
        h('span', null, h('strong', null, t('Bitte nichts über Geschenke, Reservierungen oder Ideen schreiben. ')),
          t('Die Verwaltung liest jede Rückmeldung, und vielleicht ist sie gerade selbst beschenkt.'))),
      field(t('Deine Rückmeldung'), text),
      h('p', { class: 'muted small' }, t('Geht automatisch mit: Seite „{page}“, {device}, App-Version {version}, Sprache {lang}. Keine Inhalte deiner Listen.',
        { page: t(PAGES[ctx.page] || PAGES.other), device: ctx.device, version: ctx.app_version, lang: ctx.lang === 'en' ? 'English' : 'Deutsch' })),
      sendButton);
  });
}

function ticketCard(ticket, fresh) {
  return h('li', { class: `card ticket${fresh ? ' ticket-news' : ''}` },
    h('div', { class: 'ticket-head' },
      h('span', { class: 'pill small' }, t(KINDS[ticket.kind] || KINDS.bug)),
      h('span', { class: `pill small ticket-status s-${ticket.status}` }, t(STATUS[ticket.status] || STATUS.new)),
      h('span', { class: 'muted small' }, relTime(ticket.created_at))),
    h('p', { class: 'ticket-body' }, ticket.body),
    ticket.answer ? h('p', { class: 'ticket-answer' }, h('strong', null, t('Antwort: ')), ticket.answer) : null);
}

// The section on the help page: the button, and below it the own tickets (loaded when the page opens).
export function feedbackSection() {
  const list = h('ul', { class: 'cards ticket-list' });
  const mine = h('div', { class: 'stack', hidden: true }, h('h3', null, t('Meine Rückmeldungen')), list);
  const load = async () => {
    const hadNews = feedbackNews() > 0;
    try {
      const tickets = await myFeedback();
      list.replaceChildren(...tickets.map((ticket) => ticketCard(ticket, hadNews && !ticket.answer_seen)));
      mine.hidden = !tickets.length;
      if (hadNews) await markSeen();
    } catch (e) {
      console.warn('own feedback', e); // without 021 on the server simply no list
    }
  };
  load();
  return h('section', { class: 'card stack', id: 'feedback' },
    h('h2', null, t('Feedback und Fehler')),
    h('p', null, t('Etwas klappt nicht, stört dich oder du hast eine Idee? Schreib es hier. Du siehst unten, was daraus wird.')),
    h('button', { class: 'btn primary', type: 'button', onClick: () => openFeedback(load) }, t('Feedback geben')),
    mine);
}
