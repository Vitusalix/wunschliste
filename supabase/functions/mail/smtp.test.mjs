// Unit test for smtp.ts and texts.ts against a small pretend mail server on this computer (no real mail goes out).
// Run: node supabase/functions/mail/smtp.test.mjs   (Node 24 runs the .ts files directly)
import assert from 'node:assert/strict';
import net from 'node:net';
import { buildMessage, isAddress, cleanAddress, sendMails } from './smtp.ts';
import { groupLink, codeMail, inviteMail, announceMail, remindMail, APP_URL } from './texts.ts';

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`ok  ${name}`);
}

// A pretend server: takes AUTH PLAIN for user/pass, refuses recipients that start with "no", records every mail.
function fakeServer({ pass = 'secret pass' } = {}) {
  const got = { auth: [], mails: [], commands: [] };
  const server = net.createServer((socket) => {
    let buffer = '';
    let inData = false;
    let current = null;
    socket.write('220 fake ESMTP\r\n');
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      for (;;) {
        if (inData) {
          const end = buffer.indexOf('\r\n.\r\n');
          if (end < 0) return;
          current.data = buffer.slice(0, end);
          buffer = buffer.slice(end + 5);
          inData = false;
          got.mails.push(current);
          socket.write('250 queued\r\n');
          continue;
        }
        const end = buffer.indexOf('\r\n');
        if (end < 0) return;
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        got.commands.push(line.split(' ')[0]);
        if (line.startsWith('EHLO')) socket.write('250-fake\r\n250-AUTH PLAIN LOGIN\r\n250 8BITMIME\r\n');
        else if (line.startsWith('AUTH PLAIN ')) {
          const [, user, pw] = Buffer.from(line.slice(11), 'base64').toString('utf8').split('\0');
          got.auth.push(user);
          socket.write(pw === pass ? '235 ok\r\n' : '535 bad\r\n');
        } else if (line.startsWith('MAIL FROM:')) { current = { from: line.slice(10), to: [] }; socket.write('250 ok\r\n'); }
        else if (line.startsWith('RCPT TO:')) {
          const to = line.slice(8);
          if (to.startsWith('<no')) socket.write('550 no such user\r\n');
          else { current.to.push(to); socket.write('250 ok\r\n'); }
        } else if (line === 'DATA') { inData = true; socket.write('354 go\r\n'); }
        else if (line === 'RSET') { current = null; socket.write('250 ok\r\n'); }
        else if (line === 'QUIT') { socket.end('221 bye\r\n'); }
        else socket.write('500 what\r\n');
      }
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, got, port: server.address().port })));
}

// node:net socket in the shape of a Deno connection
function connect(port) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, '127.0.0.1', () => {
      const queue = [];
      const waiting = [];
      let ended = false;
      socket.on('data', (chunk) => (waiting.length ? waiting.shift()(chunk) : queue.push(chunk)));
      socket.on('end', () => { ended = true; while (waiting.length) waiting.shift()(null); });
      resolve({
        async read(buffer) {
          const chunk = queue.length ? queue.shift() : ended ? null : await new Promise((r) => waiting.push(r));
          if (!chunk) return null;
          if (chunk.length > buffer.length) { queue.unshift(chunk.subarray(buffer.length)); }
          const part = chunk.subarray(0, buffer.length);
          buffer.set(part);
          return part.length;
        },
        write: (data) => new Promise((r) => socket.write(data, () => r(data.length))),
        close: () => socket.destroy(),
      });
    });
    socket.on('error', reject);
  });
}

const decodeBody = (data) => {
  const [head, body] = data.split('\r\n\r\n');
  return { head, text: Buffer.from(body.replace(/\r\n/g, ''), 'base64').toString('utf8') };
};
const account = { user: 'sender@example.org', pass: 'secret pass', fromName: 'Wunschliste' };

await test('every mail its own transaction with one recipient', async () => {
  const { server, got, port } = await fakeServer();
  const results = await sendMails(await connect(port), account, [
    { to: 'a@example.org', subject: 'Einladung zur Wunschliste', text: 'Hallo\nÄpfel' },
    { to: 'b@example.org', subject: 'Grüße', text: '.dot at the start' },
  ]);
  server.close();
  assert.deepEqual(results, [true, true]);
  assert.deepEqual(got.auth, ['sender@example.org']);
  assert.equal(got.mails.length, 2);
  assert.deepEqual(got.mails.map((m) => m.to), [['<a@example.org>'], ['<b@example.org>']]);
  const first = decodeBody(got.mails[0].data);
  assert.equal(first.text, 'Hallo\r\nÄpfel');
  assert.match(first.head, /^To: <a@example\.org>$/m);
  assert.doesNotMatch(first.head, /<b@example/);
  assert.match(decodeBody(got.mails[1].data).head, /^Subject: =\?UTF-8\?B\?R3LDvMOfZQ==\?=$/m);
  assert.equal(decodeBody(got.mails[1].data).text, '.dot at the start');
  assert.equal(got.commands.at(-1), 'QUIT');
});

await test('a refused recipient does not stop the others', async () => {
  const { server, got, port } = await fakeServer();
  const results = await sendMails(await connect(port), account, [
    { to: 'nobody@example.org', subject: 's', text: 't' },
    { to: 'c@example.org', subject: 's', text: 't' },
  ]);
  server.close();
  assert.deepEqual(results, [false, true]);
  assert.deepEqual(got.mails.map((m) => m.to), [['<c@example.org>']]);
  assert.ok(got.commands.includes('RSET'));
});

await test('a wrong password sends nothing and says so', async () => {
  const { server, got, port } = await fakeServer({ pass: 'other' });
  await assert.rejects(sendMails(await connect(port), account, [{ to: 'a@example.org', subject: 's', text: 't' }]), /smtp auth: 535/);
  server.close();
  assert.equal(got.mails.length, 0);
});

await test('an address with a header in it is never sent', async () => {
  const { server, got, port } = await fakeServer();
  const evil = 'x@example.org>\r\nBcc: <y@example.org';
  const results = await sendMails(await connect(port), account, [{ to: evil, subject: 's', text: 't' }]);
  server.close();
  assert.deepEqual(results, [false]);
  assert.equal(got.mails.length, 0);
  assert.ok(!got.commands.includes('RCPT'));
  assert.throws(() => buildMessage('sender@example.org', 'W', { to: evil, subject: 's', text: 't' }), /bad address/);
});

await test('a line break in a subject stays one header line', () => {
  const text = buildMessage('sender@example.org', 'W', { to: 'a@example.org', subject: 'x\r\nBcc: y@example.org', text: 't' });
  assert.doesNotMatch(text, /^Bcc:/m);
});

await test('addresses: only plain ones', () => {
  assert.equal(cleanAddress('  Ben@Example.ORG '), 'ben@example.org');
  for (const ok of ['a@example.org', 'a.b+c@sub.example.de']) assert.ok(isAddress(ok), ok);
  for (const bad of ['', 'a', 'a@b', 'a b@example.org', 'a@example.org\n', '<a@example.org>', 'a@b.c']) assert.ok(!isAddress(bad), bad);
});

await test('texts say nothing about wishes, events or people', () => {
  assert.equal(groupLink('abcd efgh-2345 6789'), `${APP_URL}#g=ABCD-EFGH-2345-6789`);
  assert.equal(groupLink('ABCD-EFGH-2345'), null);
  assert.match(codeMail('a@example.org', '123456').text, /123456/);
  assert.match(inviteMail('a@example.org', 'https://x.test/#g=L').text, /Platz einnehmen: https:\/\/x\.test\/#g=L/);
  const june = { y: 2026, m: 6, d: 1 };
  for (const mail of [announceMail('a@example.org', june), remindMail('a@example.org', 3, june), remindMail('a@example.org', 1, june)]) {
    assert.match(mail.text, new RegExp(APP_URL.replace(/[./]/g, '\\$&')));
    assert.ok(!/Geburtstag|Weihnacht|Wunsch:|Chat/.test(mail.subject + mail.text));
    assert.ok(!mail.html.includes('class="band"'), 'no Christmas look in June');
  }
  assert.match(remindMail('a@example.org', 3, june).text, /in drei Wochen/);
  assert.match(remindMail('a@example.org', 1, june).text, /In einer Woche ist es so weit/);
});

await test('Christmas: the look from 1 to 26 December, the words only for 24 to 26 December', async () => {
  const { berlinDay, isAdvent, remindsChristmas } = await import('./texts.ts');
  assert.deepEqual(berlinDay(new Date('2026-11-30T23:30:00Z')), { y: 2026, m: 12, d: 1 }); // already December in Berlin
  assert.ok(isAdvent({ y: 2026, m: 12, d: 1 }) && isAdvent({ y: 2026, m: 12, d: 26 }));
  assert.ok(!isAdvent({ y: 2026, m: 11, d: 30 }) && !isAdvent({ y: 2026, m: 12, d: 27 }));
  // 3 weeks: sent 19 to 21 days ahead, so from 3 to 7 December for Christmas; 1 week: from 17 to 21 December
  for (const d of [3, 4, 5, 6, 7]) assert.ok(remindsChristmas({ y: 2026, m: 12, d }, 3), `3 weeks on ${d}.12.`);
  for (const d of [2, 8]) assert.ok(!remindsChristmas({ y: 2026, m: 12, d }, 3), `not 3 weeks on ${d}.12.`);
  for (const d of [17, 21]) assert.ok(remindsChristmas({ y: 2026, m: 12, d }, 1), `1 week on ${d}.12.`);
  assert.ok(!remindsChristmas({ y: 2026, m: 12, d: 16 }, 1));
  const xmas = remindMail('a@example.org', 1, { y: 2026, m: 12, d: 17 });
  assert.equal(xmas.subject, 'In einer Woche ist Weihnachten');
  assert.match(xmas.html, /class="band"/);
  const december = remindMail('a@example.org', 3, { y: 2026, m: 12, d: 10 }); // a birthday at the end of December
  assert.ok(!/Weihnacht/.test(december.subject + december.text));
  assert.match(december.html, /class="band"/);
  assert.match(december.text, /Mit festlichen Grüßen/);
});

await test('designed mails: text and HTML in one, nothing loaded from elsewhere', async () => {
  const { server, got, port } = await fakeServer();
  const mail = inviteMail('a@example.org', 'https://vitusalix.github.io/wunschliste/#g=ABCD-EFGH-2345-6789');
  await sendMails(await connect(port), account, [mail]);
  server.close();
  const data = got.mails[0].data;
  const boundary = data.match(/boundary="([^"]+)"/)[1];
  const parts = data.split(`--${boundary}`).slice(1, -1).map((p) => decodeBody(p.replace(/^\r\n/, '')));
  assert.equal(parts.length, 2);
  assert.match(parts[0].head, /text\/plain/);
  assert.match(parts[1].head, /text\/html/);
  assert.match(parts[1].text, /href="https:\/\/vitusalix\.github\.io\/wunschliste\/#g=ABCD-EFGH-2345-6789"/);
  assert.ok(!/<img|src=|url\(|@import|<script|<link/i.test(parts[1].text), 'loads something');
  const hosts = [...parts[1].text.matchAll(/https?:\/\/[^"'\s<]+/g)].map((m) => new URL(m[0]).host);
  assert.deepEqual([...new Set(hosts)], ['vitusalix.github.io']);
  assert.ok(data.trimEnd().endsWith(`--${boundary}--`));
});

await test('HTML escapes what it shows', async () => {
  const { renderHtml } = await import('./html.ts');
  const html = renderHtml({ preheader: '<x>', icon: '<b>', heading: 'a & b', lines: ['<script>'], button: { label: '"', url: 'https://x.test/?a=1&b=2' } });
  assert.ok(!html.includes('<script>') && !html.includes('<x>'));
  assert.match(html, /a &#38; b/);
  assert.match(html, /href="https:\/\/x\.test\/\?a=1&#38;b=2"/);
});

await test('English mails: the same mails in English, German when the language is unknown', async () => {
  const { pickLang, WORDS } = await import('./words.ts');
  assert.equal(pickLang('en'), 'en');
  for (const other of ['de', 'EN', 'fr', '', null, undefined, 1]) assert.equal(pickLang(other), 'de');
  // both word lists have exactly the same parts
  const shape = (o) => Object.keys(o).sort().map((k) => [k, typeof o[k] === 'object' && !Array.isArray(o[k]) ? shape(o[k]) : typeof o[k]]);
  assert.deepEqual(shape(WORDS.en), shape(WORDS.de));
  const june = { y: 2026, m: 6, d: 1 };
  const all = [codeMail('a@example.org', '123456', june, 'en'), inviteMail('a@example.org', 'https://x.test/#g=L', june, 'en'),
    announceMail('a@example.org', june, 'en'), remindMail('a@example.org', 3, june, 'en'), remindMail('a@example.org', 1, june, 'en'),
    remindMail('a@example.org', 1, { y: 2026, m: 12, d: 17 }, 'en'), remindMail('a@example.org', 3, { y: 2026, m: 12, d: 5 }, 'en')];
  for (const mail of all) {
    assert.match(mail.html, /<html lang="en">/);
    // no German left, apart from the name of the app and the German menu name it points to
    const words = (mail.subject + ' ' + mail.text).replace(/Wunschliste|„Termine“|“Termine”/g, '');
    assert.ok(!/\b(der|die|das|und|dich|deine?|Mail|Gruppe|Termin|Grüßen)\b/.test(words), `German in: ${mail.subject}`);
  }
  assert.equal(all[0].subject, 'Your code for the Wunschliste: 123456');
  assert.match(all[1].text, /Take your place: https:\/\/x\.test\/#g=L/);
  assert.equal(all[3].subject, 'Three weeks to go');
  assert.equal(all[5].subject, 'Christmas is one week away');
  assert.match(all[5].html, /class="band"/);
  assert.equal(all[6].subject, 'Christmas is three weeks away');
  // the German mails stay as they were
  assert.match(codeMail('a@example.org', '1', june).html, /<html lang="de">/);
  assert.equal(remindMail('a@example.org', 3, june).subject, 'Noch drei Wochen');
  assert.equal(remindMail('a@example.org', 3, june, undefined).subject, 'Noch drei Wochen');
});

console.log(`${passed} passed`);
