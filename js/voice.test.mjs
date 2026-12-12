// node js/voice.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickType, baseType, extOf, audioPath, clock, clampMs, isVoice, isVoiceOnly, MAX_MS } from './voice.js';

test('the format: AAC in mp4 first (plays on iPhones and Android), else Opus in webm, a bare mp4 only after that', () => {
  assert.equal(pickType((x) => ['audio/mp4', 'audio/webm'].includes(x)), 'audio/webm');
  assert.equal(pickType((x) => x === 'audio/mp4'), 'audio/mp4'); // an older Safari
  assert.equal(pickType((x) => x.startsWith('audio/webm')), 'audio/webm;codecs=opus');
  assert.equal(pickType((x) => x === 'audio/mp4;codecs=mp4a.40.2' || x === 'audio/webm'), 'audio/mp4;codecs=mp4a.40.2');
  assert.equal(pickType(() => false), '');
  assert.equal(pickType(() => { throw new Error('old browser'); }), '');
});

test('the type without codecs, as the bucket knows it, and the file ending', () => {
  assert.equal(baseType('audio/webm;codecs=opus'), 'audio/webm');
  assert.equal(baseType('Audio/MP4; codecs="mp4a.40.2"'), 'audio/mp4');
  assert.equal(baseType(''), 'audio/webm');
  assert.deepEqual(['audio/mp4', 'audio/webm;codecs=opus', 'audio/ogg', 'audio/aac', 'audio/mpeg', 'audio/x-m4a', 'audio/wav']
    .map(extOf), ['m4a', 'webm', 'ogg', 'aac', 'mp3', 'm4a', 'webm']);
});

test('the path: my own folder of exactly this chat, a name the server takes', () => {
  assert.equal(audioPath({ circle: 'c1', owner: 'p2', me: 'p1', type: 'audio/mp4', name: '1b4e28ba-2fa1-11d2-883f-0016d3cca427' }),
    'c1/p2/p1/1b4e28ba-2fa1-11d2-883f-0016d3cca427.m4a');
  assert.equal(audioPath({ circle: 'c1', owner: 'p2', me: 'p1', type: 'audio/webm', name: '../x y_z' }), 'c1/p2/p1/xyz.webm');
  assert.equal(audioPath({ circle: 'c', owner: 'o', me: 'm', type: 'audio/ogg', name: 'a'.repeat(80) }).split('/')[3], `${'a'.repeat(64)}.ogg`);
});

test('the length: 0:07, 1:42, never more than two minutes and never 0', () => {
  assert.deepEqual([0, 7000, 59_600, 102_000, MAX_MS].map(clock), ['0:00', '0:07', '1:00', '1:42', '2:00']);
  assert.equal(clampMs(130_000), MAX_MS);
  assert.equal(clampMs(0), 1);
  assert.equal(clampMs(4321.6), 4322);
});

test('only a message that is nothing but a recording is left untranslated', () => {
  assert.equal(isVoiceOnly({ body: '🎤', audio_path: 'c/o/m/x.m4a' }), true);
  assert.equal(isVoiceOnly({ body: 'Hört mal', audio_path: 'c/o/m/x.m4a' }), false);
  assert.equal(isVoice({ body: 'Hört mal', audio_path: 'c/o/m/x.m4a' }), true);
  assert.equal(isVoiceOnly({ body: '🎤' }), false);
});
