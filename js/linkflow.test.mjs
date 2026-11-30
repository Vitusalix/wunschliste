// Unit test for js/linkflow.js. Run: node js/linkflow.test.mjs
// The code in here is invented.
import assert from 'node:assert/strict';
import { makeLinkFlow, SIGN_IN_WAIT } from './linkflow.js';

let passed = 0;
const test = async (name, fn) => { await fn(); passed += 1; console.log(`ok  ${name}`); };
const CODE = 'K7QM-2XTR-9HBW';
const ME = { id: 'me' };
const BEN = { id: 'ben' };
const tick = (ms = 0) => new Promise((resolve) => { setTimeout(resolve, ms); });
const fail = () => Promise.reject(new Error('no network'));

// A flow that writes down what happens, in order.
function setup(parts = {}) {
  const log = [];
  const t = { log, shown: null, retry: null, flow: null };
  t.flow = makeLinkFlow({
    create: async (person, own) => { log.push('create'); return parts.create ? parts.create(person, own) : CODE; },
    signIn: async (code) => { log.push(`signIn ${code === CODE}`); if (parts.signIn) await parts.signIn(); log.push('signed in'); },
    show: (person, code, signedIn, retry) => {
      log.push(`show ${person.id} ${code === CODE} ${signedIn}`);
      t.retry = retry;
      return (now) => log.push(`update ${now}`);
    },
    reload: async () => { log.push('reload'); if (parts.reload) await parts.reload(); },
    reloadFailed: (...args) => log.push(`reload failed ${args.length}`),
    wait: () => log.push('wait'),
    limit: 30,
  });
  return t;
}

await test('own link: create, sign in, show, reload, in this order', async () => {
  const t = setup();
  await t.flow(ME, true);
  assert.deepEqual(t.log, ['create', 'signIn true', 'signed in', 'show me true true', 'reload']);
});
await test('link of someone else: never signs this device in with it', async () => {
  const t = setup();
  await t.flow(BEN, false);
  assert.deepEqual(t.log, ['create', 'show ben true null', 'reload']);
});
await test('the link is there before reloading is done', async () => {
  let done;
  const t = setup({ reload: () => new Promise((resolve) => { done = resolve; }) });
  const run = t.flow(BEN, false);
  await tick();
  assert.deepEqual(t.log, ['create', 'show ben true null', 'reload']);
  done();
  await run;
});
await test('reloading fails: the link stays, one short message without any detail', async () => {
  for (const own of [true, false]) {
    const t = setup({ reload: fail });
    await t.flow(own ? ME : BEN, own);
    assert.equal(t.log.filter((l) => l.startsWith('show')).length, 1);
    assert.deepEqual(t.log.slice(-2), ['reload', 'reload failed 0']);
  }
});
await test('signing in fails: the link is shown all the same, and nothing is reloaded', async () => {
  const t = setup({ signIn: fail });
  await t.flow(ME, true);
  assert.deepEqual(t.log, ['create', 'signIn true', 'show me true false']);
});
await test('trying again after a failed sign-in', async () => {
  let works = false;
  const t = setup({ signIn: () => (works ? null : fail()) });
  await t.flow(ME, true);
  assert.equal(await t.retry(), false);
  assert.deepEqual(t.log.slice(-2), ['signIn true', 'update false']);
  works = true;
  assert.equal(await t.retry(), true);
  assert.deepEqual(t.log.slice(-4), ['signIn true', 'signed in', 'update true', 'reload']);
});
await test('a sign-in that hangs does not hold the link back', async () => {
  let done;
  const t = setup({ signIn: () => new Promise((resolve) => { done = resolve; }) });
  const run = t.flow(ME, true);
  await tick(60);
  assert.deepEqual(t.log, ['create', 'signIn true', 'show me true late']);
  done();
  await run;
  assert.deepEqual(t.log.slice(-3), ['signed in', 'update true', 'reload']);
});
await test('a sign-in that hangs and then fails', async () => {
  const t = setup({ signIn: async () => { await tick(60); throw new Error('no network'); } });
  await t.flow(ME, true);
  assert.deepEqual(t.log, ['create', 'signIn true', 'show me true late', 'update false']);
});
await test('no second own link while a slow sign-in is still running, but links for others are fine', async () => {
  let done;
  const t = setup({ signIn: () => new Promise((resolve) => { done = resolve; }) });
  const run = t.flow(ME, true);
  await tick(60);
  await t.flow(ME, true);
  assert.equal(t.log.at(-1), 'wait');
  await t.flow(BEN, false);
  assert.equal(t.log.filter((l) => l === 'create').length, 2);
  done();
  await run;
  const again = t.flow(ME, true);
  await tick();
  done();
  await again;
  assert.equal(t.log.filter((l) => l === 'create').length, 3);
});
await test('called off or not created: nothing happens', async () => {
  for (const nothing of [null, undefined, false, '']) {
    const t = setup({ create: () => nothing });
    await t.flow(ME, true);
    assert.deepEqual(t.log, ['create']);
  }
});
await test('a double tap makes one link, also while the sign-in is running', async () => {
  const t = setup({ create: async () => { await tick(10); return CODE; }, signIn: () => tick(10) });
  const runs = [t.flow(ME, true), t.flow(ME, true)];
  await tick(15);
  runs.push(t.flow(BEN, false));
  await Promise.all(runs);
  assert.equal(t.log.filter((l) => l === 'create').length, 1);
  assert.equal(t.log.filter((l) => l.startsWith('show')).length, 1);
  assert.equal(t.log.filter((l) => l === 'wait').length, 2);
});
await test('afterwards the next link can be made, even while the lists are still reloading', async () => {
  let done;
  const t = setup({ reload: () => new Promise((resolve) => { done = resolve; }) });
  const first = t.flow(BEN, false);
  await tick();
  const second = t.flow({ id: 'cleo' }, false);
  done();
  await tick();
  done();
  await Promise.all([first, second]);
  assert.equal(t.log.filter((l) => l.startsWith('show')).length, 2);
});
await test('after a failure the next link can be made', async () => {
  for (const create of [() => null, () => fail()]) {
    let first = true;
    const t = setup({ create: () => { if (first) { first = false; return create(); } return CODE; } });
    await t.flow(BEN, false).catch(() => {});
    await t.flow(BEN, false);
    assert.equal(t.log.filter((l) => l.startsWith('show')).length, 1);
  }
});
await test('nobody has to wait long for their link', () => {
  assert.ok(SIGN_IN_WAIT <= 5000);
});
console.log(`link flow: ${passed}/${passed} passed`);
