// Unit test for admin.ts, the two mails for the admins. Run: node supabase/functions/mail/admin.test.mjs (Node 24 runs .ts)
import assert from 'node:assert/strict';
import { feedbackMail, errorsMail, ADMIN_URL } from './admin.ts';

let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log(`ok  ${name}`); };
const day = { y: 2026, m: 11, d: 3 };

test('feedback mail names the kind and the way to the admin page, in both languages', () => {
  const de = feedbackMail('a@example.org', 'idea', day, 'de');
  assert.equal(de.subject, 'Neue Rückmeldung: Wunsch oder Idee');
  assert.match(de.text, /Verwaltung/);
  assert.ok(de.text.includes(ADMIN_URL) && de.html.includes(ADMIN_URL));
  const en = feedbackMail('a@example.org', 'bug', day, 'en');
  assert.equal(en.subject, 'New feedback: Bug');
  assert.match(en.html, /lang="en"/);
  assert.equal(feedbackMail('a@example.org', '<script>', day, 'de').subject, 'Neue Rückmeldung: Fehler'); // unknown kind
});

test('error mail: most frequent first as given, at most 10 lines, escaped, counts summed', () => {
  const lines = Array.from({ length: 12 }, (_, i) => ({ kind: 'error', place: `js/a${i}.js:${i}`, message: i ? 'x is <b>' : '',
    app_version: i === 1 ? null : '2026-12-05', new_count: 12 - i, devices: i ? 2 : 1 }));
  const m = errorsMail('a@example.org', lines, day, 'de');
  assert.equal(m.subject, 'Wunschliste: 78 Fehler seit gestern');
  assert.match(m.text, /12× js\/a0\.js:0: error \(2026-12-05, 1 Gerät\)/);
  assert.match(m.text, /11× js\/a1\.js:1: x is <b> \(\?, 2 Geräte\)/);
  assert.ok(!m.text.includes('a10.js'));
  assert.match(m.text, /… und 2 weitere/);
  assert.ok(!m.html.includes('<b>') && m.html.includes('&#60;b&#62;'));
  const one = errorsMail('a@example.org', [lines[11]], day, 'en');
  assert.equal(one.subject, 'Wunschliste: 1 error since yesterday');
  assert.match(one.text, /2 devices/);
});

test('December wears the Christmas look like the other mails', () => {
  assert.notEqual(feedbackMail('a@example.org', 'bug', { y: 2026, m: 12, d: 5 }, 'de').html, feedbackMail('a@example.org', 'bug', day, 'de').html);
});

console.log(`\n${passed} tests passed`);
