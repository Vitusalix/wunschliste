// Playing a voice message in a chat bubble (030): a round play button, a bar and the length, counting while it plays.
// One player per message for as long as the app runs: the chat redraws its bubbles on every change, a recording that
// is playing goes on and its player moves along into the new bubble. Only one plays at a time.
import { h, icon, toast, noteError } from '../ui.js';
import { t } from '../i18n.js';
import { sb } from '../supa.js';
import { clock } from '../voice.js';

const urls = new Map(); // path -> { url, until }
async function urlOf(path) {
  const known = urls.get(path);
  if (known && known.until > Date.now()) return known.url;
  const { data, error } = await sb.storage.from('chat-audio').createSignedUrl(path, 3600);
  if (error) throw error;
  urls.set(path, { url: data.signedUrl, until: Date.now() + 50 * 60_000 });
  return data.signedUrl;
}

const players = new Map(); // message id -> node
let playing = null;

export function voicePlayer(message) {
  const known = players.get(message.id);
  if (known) return known;
  const total = message.audio_ms || 0;
  const audio = new Audio();
  audio.preload = 'none';
  const fill = h('span', { class: 'voice-fill' });
  const time = h('span', { class: 'voice-time' }, clock(total));
  const label = () => t('Sprachnachricht abspielen ({time})', { time: clock(total) });
  const button = h('button', { class: 'voice-play', type: 'button', 'aria-label': label() }, icon('play'));
  const node = h('div', { class: 'voice' }, button, h('span', { class: 'voice-bar', 'aria-hidden': 'true' }, fill), time);
  const show = (on) => {
    button.replaceChildren(icon(on ? 'pause' : 'play'));
    button.setAttribute('aria-label', on ? t('Anhalten') : label());
    node.classList.toggle('is-playing', on);
  };
  // iPhones only play straight from the tap: the address is fetched beforehand, not after it
  const ready = urlOf(message.audio_path).then((url) => { audio.src = url; }, () => {});
  audio.addEventListener('timeupdate', () => {
    const ms = audio.currentTime * 1000;
    fill.style.width = `${total ? Math.min(100, (ms / total) * 100) : 0}%`;
    time.textContent = clock(ms);
  });
  audio.addEventListener('play', () => show(true));
  audio.addEventListener('pause', () => show(false));
  audio.addEventListener('ended', () => { fill.style.width = '0%'; time.textContent = clock(total); if (playing === audio) playing = null; });
  button.addEventListener('click', async (event) => {
    event.stopPropagation();
    if (!audio.paused) { audio.pause(); return; }
    if (playing && playing !== audio) playing.pause();
    playing = audio;
    try {
      if (!audio.src) { await ready; if (!audio.src) audio.src = await urlOf(message.audio_path); }
      await audio.play();
    } catch (e) {
      show(false);
      console.warn('voice message did not play', e?.message);
      noteError(e, 'js/views/voiceplay.js');
      toast(t('Die Sprachnachricht lässt sich gerade nicht abspielen. Bitte nochmal tippen.'), 'error');
    }
  });
  players.set(message.id, node);
  return node;
}
