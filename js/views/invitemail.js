// The group link by mail: the admin types addresses, the server sends each one its own mail. Nothing is stored.
import { h, sheet, busy, toast, plural } from '../ui.js';
import { splitAddresses, sendInvites } from '../mail.js';

export function openInviteMail(circle, url) {
  const code = String(url).split('#g=')[1] || '';
  sheet(`Link per Mail an ${circle.name}`, (close) => {
    const input = h('textarea', { rows: 3, inputmode: 'email', autocomplete: 'off', placeholder: 'oma@beispiel.de, onkel@beispiel.de' });
    const send = h('button', { class: 'btn primary', type: 'submit' }, 'Senden');
    const submit = async (event) => {
      event.preventDefault();
      const { good, bad } = splitAddresses(input.value);
      if (bad.length) { toast(`Keine Mail-Adresse: ${bad.slice(0, 2).join(', ')}`, 'error'); return; }
      if (!good.length) { toast('Trag mindestens eine Adresse ein.', 'error'); return; }
      if (good.length > 10) { toast('Höchstens 10 Adressen auf einmal.', 'error'); return; }
      const result = await busy(send, () => sendInvites(code, good));
      if (!result) return;
      close(true);
      toast(result.sent === result.of ? `${plural(result.sent, 'Mail', 'Mails')} verschickt`
        : `${result.sent} von ${result.of} Mails verschickt. Stimmen die anderen Adressen?`, result.sent === result.of ? 'info' : 'error');
    };
    return h('form', { class: 'stack', onSubmit: submit },
      h('p', null, 'Jede Adresse bekommt eine eigene Mail mit dem Link. Niemand sieht die anderen Adressen, und die App speichert sie nicht.'),
      input,
      h('p', { class: 'muted small' }, 'Bis zu 10 auf einmal, durch Komma oder Zeilen getrennt. Hineinkommen kann trotzdem nur, wen du freigibst.'),
      h('div', { class: 'row end' }, send));
  });
}
