// Unit test for texts.ts. Run: node supabase/functions/notify/texts.test.mjs   (Node 24 runs the .ts file directly)
import assert from 'node:assert/strict';
import { langOf, chatNotice, dmNotice, newsNotice, feedbackNotice } from './texts.ts';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`ok  ${name}`);
}

test('language: only en is English, everything else German', () => {
  assert.equal(langOf('en'), 'en');
  assert.equal(langOf('de'), 'de');
  assert.equal(langOf(null), 'de');
  assert.equal(langOf('fr'), 'de');
});

test('chat in German, as before', () => {
  assert.deepEqual(chatNotice('de', 'Kim', 'Ben'), { title: 'Chat zu Kim', body: 'Ben hat geschrieben.' });
  assert.deepEqual(chatNotice('de', 'Kim', 'Ben', 'Familie'), { title: 'Chat zu Kim (Familie)', body: 'Ben hat geschrieben.' });
  assert.deepEqual(chatNotice('de', undefined, undefined), { title: 'Chat zu Jemand', body: 'Jemand hat geschrieben.' });
});

test('chat of two, text and voice, both languages', () => {
  assert.deepEqual(dmNotice('de', 'Ben'), { title: 'Nachricht von Ben', body: 'Ben hat dir geschrieben.' });
  assert.deepEqual(dmNotice('de', 'Ben', true), { title: 'Nachricht von Ben', body: 'Ben hat dir eine Sprachnachricht geschickt.' });
  assert.deepEqual(dmNotice('en', 'Ben'), { title: 'Message from Ben', body: 'Ben sent you a message.' });
  assert.deepEqual(dmNotice('en', undefined, true), { title: 'Message from Someone', body: 'Someone sent you a voice message.' });
});

test('test chat with oneself, text and voice, both languages', () => {
  assert.deepEqual(dmNotice('de', 'Ben', false, true), { title: 'Testnachricht', body: 'Ben hat dir geschrieben.' });
  assert.deepEqual(dmNotice('de', 'Ben', true, true), { title: 'Testnachricht', body: 'Ben hat dir eine Sprachnachricht geschickt.' });
  assert.deepEqual(dmNotice('en', 'Ben', false, true), { title: 'Test message', body: 'Ben sent you a message.' });
  assert.deepEqual(dmNotice('en', undefined, true, true), { title: 'Test message', body: 'Someone sent you a voice message.' });
});

test('chat in English', () => {
  assert.deepEqual(chatNotice('en', 'Kim', 'Ben'), { title: 'Chat about Kim', body: 'Ben wrote.' });
  assert.deepEqual(chatNotice('en', 'Kim', 'Ben', 'Family'), { title: 'Chat about Kim (Family)', body: 'Ben wrote.' });
  assert.deepEqual(chatNotice('en', undefined, undefined), { title: 'Chat about Someone', body: 'Someone wrote.' });
});

test('voice messages, never with their content', () => {
  assert.deepEqual(chatNotice('de', 'Kim', 'Ben', '', true), { title: 'Chat zu Kim', body: 'Ben hat eine Sprachnachricht geschickt.' });
  assert.deepEqual(chatNotice('en', 'Kim', 'Ben', 'Family', true),
    { title: 'Chat about Kim (Family)', body: 'Ben sent a voice message.' });
  assert.deepEqual(chatNotice('de', 'Kim', undefined, '', true).body, 'Jemand hat eine Sprachnachricht geschickt.');
});

test('news, never with its text', () => {
  assert.deepEqual(newsNotice('de', 'Anna'), { title: 'Neuigkeit von Anna', body: 'Tippe, um sie zu lesen.' });
  assert.deepEqual(newsNotice('en', 'Anna'), { title: 'News from Anna', body: 'Tap to read it.' });
  assert.deepEqual(newsNotice('de', undefined), { title: 'Neuigkeit', body: 'Tippe, um sie zu lesen.' });
  assert.deepEqual(newsNotice('en', undefined), { title: 'News', body: 'Tap to read it.' });
});

test('feedback, only its kind', () => {
  assert.deepEqual(feedbackNotice('de', 'idea'),
    { title: 'Neue Rückmeldung: Wunsch oder Idee', body: 'Tippe, um sie in der Verwaltung zu lesen.' });
  assert.deepEqual(feedbackNotice('de', 'bug').title, 'Neue Rückmeldung: Fehler');
  assert.deepEqual(feedbackNotice('en', 'annoy'), { title: 'New feedback: Annoys me', body: 'Tap to read it under admin.' });
  assert.deepEqual(feedbackNotice('de', 'toString').title, 'Neue Rückmeldung');
  assert.deepEqual(feedbackNotice('en', undefined).title, 'New feedback');
});

console.log(`${passed} passed`);
