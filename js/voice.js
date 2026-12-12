// Voice messages in the chat (030, Vitus 12.12.: like WhatsApp: hold to record and let go to send, pull down to keep
// recording hands-free, tap to start that way at once; pause, cancel or send). This file: which format, where it goes,
// how long it is, and the recorder. The buttons: js/views/voicebar.js, playing: js/views/voiceplay.js.
// The pure parts are tested in js/voice.test.mjs. Nothing here touches the server.

export const VOICE_BODY = '🎤'; // the text of a message that is only a recording (never translated)
export const MAX_MS = 120_000; // two minutes, the server allows no more
export const BITS = 64_000; // about 1 MB for two minutes; the bucket takes 3 MB

// First what plays everywhere (AAC in mp4), then Opus in webm. A bare audio/mp4 only after that: Chrome may put Opus in
// it, and iPhones do not play Opus in mp4 (iPhone check 12.12., iOS 26.5: mp4/AAC and webm/Opus yes, mp4/Opus no).
const TYPES = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
export const pickType = (isSupported) => TYPES.find((type) => { try { return isSupported(type); } catch { return false; } }) || '';

// "audio/webm;codecs=opus" -> "audio/webm": the bucket knows the types without codecs.
export const baseType = (type) => String(type || '').split(';')[0].trim().toLowerCase() || 'audio/webm';
const EXT = { 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/mpeg': 'mp3', 'audio/webm': 'webm', 'audio/ogg': 'ogg' };
export const extOf = (type) => EXT[baseType(type)] || 'webm';

// <circle>/<list owner>/<me>/<name>.<ext>: the server checks that it lies in my own folder of exactly this chat.
export function audioPath({ circle, owner, me, type, name }) {
  const safe = String(name).replace(/[^A-Za-z0-9-]/g, '').slice(0, 64) || 'v';
  return `${circle}/${owner}/${me}/${safe}.${extOf(type)}`;
}

export const isVoice = (message) => Boolean(message?.audio_path);
export const isVoiceOnly = (message) => isVoice(message) && message.body === VOICE_BODY;
export const clampMs = (ms) => Math.max(1, Math.min(MAX_MS, Math.round(ms) || 1));

// 0:07, 1:42
export function clock(ms) {
  const secs = Math.max(0, Math.round((ms || 0) / 1000));
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
}

export const canRecord = () => typeof window !== 'undefined' && 'MediaRecorder' in window
  && Boolean(navigator.mediaDevices?.getUserMedia) && Boolean(pickType((type) => MediaRecorder.isTypeSupported(type)));

// One recording. start() asks for the microphone (the first time the phone asks the person); onTick(ms) while it runs,
// onFull() at two minutes (then it is paused, nothing is lost). stop() -> { blob, ms, type }; cancel() throws it away.
export class Recorder {
  constructor({ onTick = () => {}, onFull = () => {} } = {}) {
    Object.assign(this, { onTick, onFull, chunks: [], ms: 0, since: 0, timer: null, rec: null, stream: null });
  }

  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const type = pickType((x) => MediaRecorder.isTypeSupported(x));
    this.rec = new MediaRecorder(this.stream, { mimeType: type, audioBitsPerSecond: BITS });
    this.rec.addEventListener('dataavailable', (event) => { if (event.data?.size) this.chunks.push(event.data); });
    this.rec.start(1000);
    this.resumeClock();
  }

  get running() { return this.rec?.state === 'recording'; }
  elapsed() { return this.ms + (this.since ? performance.now() - this.since : 0); }

  resumeClock() {
    this.since = performance.now();
    this.timer = setInterval(() => {
      const ms = this.elapsed();
      this.onTick(Math.min(ms, MAX_MS));
      if (ms >= MAX_MS) { this.pause(); this.onFull(); }
    }, 200);
  }

  pause() {
    if (!this.running) return;
    this.rec.pause();
    this.ms = Math.min(MAX_MS, this.elapsed());
    this.since = 0;
    clearInterval(this.timer);
  }

  resume() {
    if (this.rec?.state !== 'paused' || this.ms >= MAX_MS) return;
    this.rec.resume();
    this.resumeClock();
  }

  stop() {
    const ms = clampMs(this.elapsed());
    clearInterval(this.timer);
    this.since = 0;
    return new Promise((resolve) => {
      if (!this.rec || this.rec.state === 'inactive') { this.release(); resolve(null); return; }
      this.rec.addEventListener('stop', () => {
        const type = this.rec.mimeType || pickType((x) => MediaRecorder.isTypeSupported(x));
        this.release();
        resolve({ blob: new Blob(this.chunks, { type: baseType(type) }), ms, type: baseType(type) });
      }, { once: true });
      this.rec.stop();
    });
  }

  cancel() {
    clearInterval(this.timer);
    try { if (this.rec && this.rec.state !== 'inactive') this.rec.stop(); } catch { /* already gone */ }
    this.chunks = [];
    this.release();
  }

  release() { this.stream?.getTracks().forEach((track) => track.stop()); this.stream = null; }
}
