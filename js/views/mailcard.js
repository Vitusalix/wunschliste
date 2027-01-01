// The own mail address: voluntary, confirmed with a 6-digit code, visible only to this person, deletable at any time.
// Mails only come for events and reminders (and a code when the address is new); everything else stays push.
import { t } from '../i18n.js';
import { h, busy, toast, confirmSheet, field } from '../ui.js';
import { mailMine, requestCode, confirmCode, deleteMail } from '../mail.js';

let mine; // undefined: not loaded, null: none, else { address, pending }
let loading = false;
let changing = false; // the person wants to type a new address while the old one stays

async function reload(redraw) {
  if (loading) return;
  loading = true;
  try {
    mine = await mailMine();
  } catch (error) {
    console.warn('mail address not loaded', error);
    mine = mine ?? null;
  } finally {
    loading = false;
  }
  redraw();
}

export function mailCard(redraw) {
  if (mine === undefined) reload(redraw);
  const body = mine === undefined ? h('p', { class: 'muted' }, t('Lädt …'))
    : mine?.pending ? codeForm(redraw)
      : mine?.address && !changing ? confirmed(redraw)
        : addressForm(redraw);
  return h('section', { class: 'card stack push-card' },
    h('h2', null, t('Mail bei Terminen')),
    h('p', { class: 'muted small' }, t('Freiwillig. Du bekommst eine kurze Mail, wenn ein Termin neu ist, und drei Wochen und eine Woche vorher. Ohne Wünsche und ohne Chat, nur mit dem Link zur App. Deine Adresse sieht niemand sonst, auch nicht die Verwaltung.')),
    body);
}

function addressForm(redraw) {
  const input = h('input', { type: 'email', autocomplete: 'email', inputmode: 'email', placeholder: t('name@beispiel.de') });
  const send = h('button', { class: 'btn primary small', type: 'submit' }, t('Code schicken'));
  const submit = async (event) => {
    event.preventDefault();
    const address = input.value.trim().toLowerCase();
    if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(address)) { toast(t('Das sieht nicht nach einer Mail-Adresse aus.'), 'error'); return; }
    const done = await busy(send, () => requestCode(address));
    if (!done) return;
    changing = false;
    toast(t('Code ist unterwegs. Schau auch im Spam-Ordner.'));
    await reload(redraw);
  };
  return h('form', { class: 'stack', onSubmit: submit },
    field(t('Deine Mail-Adresse'), input),
    h('div', { class: 'row' }, send,
      changing ? h('button', { class: 'btn ghost small', type: 'button', onClick: () => { changing = false; redraw(); } }, t('Abbrechen')) : null));
}

function codeForm(redraw) {
  const input = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 7, placeholder: '123456' });
  const ok = h('button', { class: 'btn primary small', type: 'submit' }, t('Bestätigen'));
  const submit = async (event) => {
    event.preventDefault();
    const right = await busy(ok, () => confirmCode(input.value));
    if (right === undefined) return;
    if (!right) { toast(t('Der Code stimmt nicht oder ist abgelaufen. Hol dir einen neuen.'), 'error'); return; }
    toast(t('Mail-Adresse bestätigt'));
    await reload(redraw);
  };
  const again = async () => {
    const done = await busy(null, () => requestCode(mine.pending));
    if (done) toast(t('Neuer Code ist unterwegs.'));
  };
  const cancel = async () => {
    await busy(null, () => deleteMail(true));
    await reload(redraw);
  };
  return h('form', { class: 'stack', onSubmit: submit },
    h('p', null, t('Wir haben einen 6-stelligen Code an {address} geschickt. Er gilt 15 Minuten.', { address: mine.pending })),
    field(t('Code aus der Mail'), input),
    h('div', { class: 'row' }, ok,
      h('button', { class: 'btn ghost small', type: 'button', onClick: again }, t('Neuer Code')),
      h('button', { class: 'btn ghost small', type: 'button', onClick: cancel }, t('Abbrechen'))),
    mine.address ? h('p', { class: 'muted small' }, t('Bis dahin gehen Mails weiter an {address}.', { address: mine.address })) : null);
}

function confirmed(redraw) {
  const remove = async () => {
    if (!(await confirmSheet(t('Mail-Adresse löschen?'), t('Du bekommst dann keine Mails mehr zu Terminen. Push-Mitteilungen bleiben, wie sie sind.'), t('Löschen'), true))) return;
    if ((await busy(null, () => deleteMail())) === undefined) return;
    toast(t('Mail-Adresse gelöscht'));
    await reload(redraw);
  };
  return h('div', { class: 'stack' },
    h('p', null, t('Mails gehen an {address}.', { address: mine.address })),
    h('div', { class: 'row' },
      h('button', { class: 'btn ghost small', type: 'button', onClick: () => { changing = true; redraw(); } }, t('Ändern')),
      h('button', { class: 'btn danger-ghost small', type: 'button', onClick: remove }, t('Löschen'))));
}
