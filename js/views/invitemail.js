// The group link by mail: the admin types addresses, the server sends each one its own mail. Nothing is stored.
// The invited people have no language of their own yet, so the admin picks it; it starts with the admin's own.
import { t, tn } from '../i18n.js';
import { h, sheet, busy, toast, field } from '../ui.js';
import { splitAddresses, sendInvites } from '../mail.js';
import { state } from '../store.js';
import { langOf } from '../trtext.js';

export function openInviteMail(circle, url) {
  const code = String(url).split('#g=')[1] || '';
  sheet(t('Link per Mail an {name}', { name: circle.name }), (close) => {
    const input = h('textarea', { rows: 3, inputmode: 'email', autocomplete: 'off', placeholder: t('oma@beispiel.de, onkel@beispiel.de') });
    const own = langOf(state.me);
    const lang = h('select', null,
      h('option', { value: 'de', selected: own === 'de' }, 'Deutsch'),
      h('option', { value: 'en', selected: own === 'en' }, 'English'));
    const send = h('button', { class: 'btn primary', type: 'submit' }, t('Senden'));
    const submit = async (event) => {
      event.preventDefault();
      const { good, bad } = splitAddresses(input.value);
      if (bad.length) { toast(t('Keine Mail-Adresse: {list}', { list: bad.slice(0, 2).join(', ') }), 'error'); return; }
      if (!good.length) { toast(t('Trag mindestens eine Adresse ein.'), 'error'); return; }
      if (good.length > 10) { toast(t('Höchstens 10 Adressen auf einmal.'), 'error'); return; }
      const result = await busy(send, () => sendInvites(code, good, lang.value === 'en' ? 'en' : 'de'));
      if (!result) return;
      close(true);
      toast(result.sent === result.of ? tn(result.sent, '{n} Mail verschickt', '{n} Mails verschickt')
        : t('{sent} von {of} Mails verschickt. Stimmen die anderen Adressen?', { sent: result.sent, of: result.of }), result.sent === result.of ? 'info' : 'error');
    };
    return h('form', { class: 'stack', onSubmit: submit },
      h('p', null, t('Jede Adresse bekommt eine eigene Mail mit dem Link. Niemand sieht die anderen Adressen, und die App speichert sie nicht.')),
      input,
      h('p', { class: 'muted small' }, t('Bis zu 10 auf einmal, durch Komma oder Zeilen getrennt. Hineinkommen kann trotzdem nur, wen du freigibst.')),
      field(t('Sprache der Mail'), lang, t('Gilt für alle Adressen dieses Versands. Für eine andere Sprache einfach ein zweites Mal senden.')),
      h('div', { class: 'row end' }, send));
  });
}
