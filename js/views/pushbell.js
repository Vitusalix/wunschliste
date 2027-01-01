// The bell at the top of "Chats" (Vitus 01.01.2027): push notices on this device with one tap, instead of a big card.
// Off: a tap asks the browser right away. On, blocked or not possible: a tap says what that means, and how to switch off.
import { t, mark } from '../i18n.js';
import { h, icon, busy, toast, sheet } from '../ui.js';
import { pushStatus, enablePush, disablePush } from '../push.js';

const TEXTS = {
  on: mark('Ist an. Du bekommst eine Mitteilung, wenn jemand in einem Chat schreibt. Was geschrieben wurde, steht nicht darin.'),
  denied: mark('Mitteilungen sind für diese Seite blockiert. Erlauben kannst du sie in den Einstellungen des Browsers (Website-Einstellungen, dann Benachrichtigungen).'),
  'install-first': mark('Auf dem iPhone geht das nur aus der App auf dem Home-Bildschirm: unten das Teilen-Symbol, dann „Zum Home-Bildschirm“. Danach die Wunschliste von dort öffnen und hier einschalten.'),
  unsupported: mark('Dieser Browser kann keine Mitteilungen anzeigen. Am Handy klappt es mit Chrome (Android) oder Safari (iPhone).'),
};

let last = null; // shown right away on the next drawing, asked again in the background
export const knownPush = () => last;
export async function askPush() {
  last = await pushStatus().catch(() => 'unsupported');
  return last;
}

// Must run from a tap. Resolves with the new status.
export async function switchPushOn(button) {
  await busy(button, async () => {
    const result = await enablePush();
    if (result === 'granted') toast(t('Benachrichtigungen sind an'));
    else toast(t('Ohne Erlaubnis geht es leider nicht.'), 'error');
  });
  return askPush();
}

export const explainPush = (status) => sheet(t('Mitteilungen'), (close) => {
  const off = status === 'on' ? h('button', { class: 'btn ghost', type: 'button' }, t('Ausschalten')) : null;
  off?.addEventListener('click', async () => {
    const done = await busy(off, async () => { await disablePush(); return true; });
    if (!done) return;
    toast(t('Benachrichtigungen sind aus'));
    close(true);
  });
  return h('div', { class: 'stack' }, h('p', null, t(TEXTS[status])), off ? h('div', { class: 'row end' }, off) : null);
});

export function pushBell() {
  const words = h('span', null);
  const button = h('button', { class: 'btn ghost small push-bell', type: 'button', hidden: true }, icon('bell'), words);
  const show = (status) => {
    button.hidden = false;
    button.classList.toggle('is-off', status === 'off');
    words.textContent = { on: t('Mitteilungen an'), off: t('Mitteilungen einschalten') }[status] || t('Mitteilungen');
  };
  button.addEventListener('click', async () => {
    if (last === 'off') { show(await switchPushOn(button)); return; }
    await explainPush(last);
    show(await askPush());
  });
  if (last) show(last);
  askPush().then(show);
  return button;
}
