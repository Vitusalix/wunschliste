// Recording a voice message in the chat composer (030). Like WhatsApp (Vitus 12.12.): hold the microphone and let go to
// send; pull down while holding and it goes on recording without holding; a short tap starts it that way at once.
// Recording without holding: throw away, pause and go on, send. At two minutes it pauses by itself.
// The composer gets the class is-holding or is-locked (css/chat.css); what is recorded: js/voice.js.
import { h, icon, toast, friendlyError, noteError } from '../ui.js';
import { t } from '../i18n.js';
import { Recorder, clock, MAX_MS } from '../voice.js';

const TAP_MS = 350; // shorter than this is a tap: recording without holding
const PULL_PX = 48; // this far down while holding: keep on recording

// Away from the chat a recording never goes on: leaving it throws it away, a hidden app pauses it.
let current = null; // the bar of the chat on the screen
addEventListener('hashchange', () => current?.leave());
document.addEventListener('visibilitychange', () => { if (document.hidden) current?.hide(); });

// send(recording) saves it (and throws if that failed). Returns { mic, panel, stop } for the composer.
export function voiceBar(composer, { send }) {
  let rec = null;
  let done = null; // the finished recording, kept while sending (and for another try after a failure)
  let mode = 'idle'; // idle | holding | locked | sending
  let downAt = 0;
  let startY = 0;

  const clockText = h('span', { class: 'voice-clock' }, '0:00');
  const hint = h('span', { class: 'voice-hint' });
  const status = h('span', { class: 'voice-status', role: 'status' }, h('span', { class: 'voice-dot', 'aria-hidden': 'true' }), clockText, hint);
  const mic = h('button', { class: 'btn primary icon-only voice-mic', type: 'button', 'aria-label': t('Sprachnachricht aufnehmen') }, icon('mic'));
  const cancel = h('button', { class: 'btn ghost icon-only voice-cancel', type: 'button', 'aria-label': t('Aufnahme verwerfen') }, icon('trash'));
  const pause = h('button', { class: 'btn ghost icon-only voice-pause', type: 'button', 'aria-label': t('Pause') }, icon('pause'));
  const ship = h('button', { class: 'btn primary icon-only voice-send', type: 'button', 'aria-label': t('Sprachnachricht senden') }, icon('send'));
  const note = h('p', { class: 'voice-note' }, t('Sprachnachrichten werden nicht übersetzt.'));

  const show = (next) => {
    mode = next;
    composer.classList.toggle('is-holding', mode === 'holding');
    composer.classList.toggle('is-locked', mode === 'locked' || mode === 'sending');
    hint.textContent = mode === 'holding' ? t('Loslassen: senden · nach unten ziehen: weiter ohne Halten')
      : mode === 'sending' ? t('Wird gesendet …') : rec?.rec?.state === 'paused' && !done ? t('Pausiert') : '';
    const stopped = Boolean(done) || mode === 'sending';
    pause.disabled = stopped || (rec && rec.elapsed() >= MAX_MS);
    pause.replaceChildren(icon(rec?.running ? 'pause' : 'mic'));
    pause.setAttribute('aria-label', rec?.running ? t('Pause') : t('Weiter aufnehmen'));
    ship.disabled = mode === 'sending';
    cancel.disabled = mode === 'sending';
  };

  const reset = () => {
    rec?.cancel();
    rec = null;
    done = null;
    clockText.textContent = '0:00';
    show('idle');
  };

  async function begin(next) {
    if (mode !== 'idle') return;
    rec = new Recorder({
      onTick: (ms) => { clockText.textContent = `${clock(ms)} / ${clock(MAX_MS)}`; },
      onFull: () => { toast(t('Höchstens 2 Minuten. Du kannst sie jetzt senden.')); show('locked'); },
    });
    const mine = rec;
    show(next);
    try {
      await mine.start();
      navigator.vibrate?.(20);
    } catch (e) {
      if (rec === mine) reset();
      const denied = e?.name === 'NotAllowedError';
      noteError(e, 'js/views/voicebar.js');
      toast(denied ? t('Das Mikrofon ist nicht erlaubt. Du kannst es in den Einstellungen des Browsers freigeben.')
        : t('Aufnehmen geht hier leider nicht.'), 'error');
      return;
    }
    if (rec !== mine) { mine.cancel(); return; } // thrown away while the phone was asking
    show(mode);
  }

  async function finish() {
    if (!rec && !done) return;
    show('sending');
    try {
      done = done || await rec.stop();
      if (!done || done.ms < 500) { reset(); toast(t('Zu kurz. Halte das Mikrofon gedrückt, solange du sprichst.')); return; }
      await send(done);
      reset();
    } catch (e) {
      toast(friendlyError(e), 'error');
      show('locked'); // the recording is kept: send again or throw it away
    }
  }

  mic.addEventListener('contextmenu', (event) => event.preventDefault());
  mic.addEventListener('pointerdown', (event) => {
    if (event.button > 0 || mode !== 'idle') return;
    event.preventDefault();
    try { mic.setPointerCapture(event.pointerId); } catch { /* no such pointer any more: then without */ }
    downAt = performance.now();
    startY = event.clientY;
    begin('holding');
  });
  mic.addEventListener('pointermove', (event) => {
    if (mode === 'holding' && event.clientY - startY > PULL_PX) show('locked');
  });
  mic.addEventListener('pointerup', () => {
    if (mode !== 'holding') return;
    if (performance.now() - downAt < TAP_MS || !rec?.running) show('locked'); // a tap, or the phone is still asking
    else finish();
  });
  mic.addEventListener('pointercancel', () => { if (mode === 'holding') show('locked'); });
  mic.addEventListener('click', (event) => { if (event.detail === 0) begin('locked'); }); // keyboard
  cancel.addEventListener('click', () => { reset(); toast(t('Aufnahme verworfen')); });
  pause.addEventListener('click', () => { if (rec?.running) rec.pause(); else rec?.resume(); show(mode); });
  ship.addEventListener('click', finish);

  current = {
    leave: () => { if (mode !== 'idle' && mode !== 'sending') reset(); },
    hide: () => { if (mode === 'holding' || mode === 'locked') { rec?.pause(); show('locked'); } },
  };

  return { mic, panel: [cancel, status, pause, ship], note, stop: reset };
}
