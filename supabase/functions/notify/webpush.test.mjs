// Unit test for webpush.ts against the RFC 8291 example (section 5 / appendix A).
// Run: node supabase/functions/notify/webpush.test.mjs   (Node 24 runs the .ts file directly)
import assert from 'node:assert/strict';
import { encrypt, unb64u, b64u, generateVapidKeys, vapidAuthorization } from './webpush.ts';

const te = new TextEncoder();
let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`ok  ${name}`);
}

await test('RFC 8291 example message body', async () => {
  const asPublic = unb64u('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8');
  const asPrivateJwk = {
    kty: 'EC', crv: 'P-256',
    d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
    x: b64u(asPublic.slice(1, 33)),
    y: b64u(asPublic.slice(33, 65)),
  };
  const body = await encrypt(
    te.encode('When I grow up, I want to be a watermelon'),
    'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
    'BTBZMqHH6r4Tts7J_aSIgg',
    { asPrivateJwk, asPublic, salt: unb64u('DGv6ra1nlYgDCS1FRnbzlw') },
  );
  const header = 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8';
  const ciphertext = '8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ';
  assert.equal(b64u(body.slice(0, 86)), header);
  assert.equal(b64u(body.slice(86)), ciphertext);
});

await test('random sender key: a browser can decrypt it', async () => {
  const ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const uaPublic = new Uint8Array(await crypto.subtle.exportKey('raw', ua.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const message = JSON.stringify({ title: 'Chat zu Anna', body: 'Ben hat geschrieben.' });
  const body = await encrypt(te.encode(message), b64u(uaPublic), b64u(auth));

  // Decrypt like a browser would (RFC 8291 receiver side).
  const salt = body.slice(0, 16);
  const asPublic = body.slice(21, 21 + body[20]);
  const asKey = await crypto.subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, ua.privateKey, 256));
  const derive = async (s, ikm, info, len) => new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: s, info },
    await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), len * 8));
  const info = new Uint8Array([...te.encode('WebPush: info\0'), ...uaPublic, ...asPublic]);
  const ikm = await derive(auth, ecdh, info, 32);
  const cek = await derive(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await derive(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, aes,
    body.slice(21 + body[20])));
  assert.equal(plain[plain.length - 1], 2);
  assert.equal(new TextDecoder().decode(plain.slice(0, -1)), message);
});

await test('VAPID token is signed by our key and names the push service', async () => {
  const keys = await generateVapidKeys();
  assert.equal(unb64u(keys.publicKey).length, 65);
  const value = await vapidAuthorization('https://fcm.googleapis.com/fcm/send/abc', keys, 'https://example.org/');
  const [, jwt, k] = value.match(/^vapid t=([^,]+), k=(.+)$/);
  assert.equal(k, keys.publicKey);
  const [h, c, s] = jwt.split('.');
  const claims = JSON.parse(new TextDecoder().decode(unb64u(c)));
  assert.equal(claims.aud, 'https://fcm.googleapis.com');
  assert.ok(claims.exp > Date.now() / 1000);
  const pub = await crypto.subtle.importKey('raw', unb64u(keys.publicKey), { name: 'ECDSA', namedCurve: 'P-256' },
    false, ['verify']);
  const valid = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, unb64u(s), te.encode(`${h}.${c}`));
  assert.ok(valid);
});

console.log(`${passed}/3 passed`);
