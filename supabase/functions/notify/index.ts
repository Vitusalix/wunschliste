// Push notices. Since migration 023 there is one chat per list and circle; since 026 there are news from an admin;
// since 030 a chat message may be a recording (needs 030 on the server: audio_path).
// { key: true }      -> { publicKey } so a device can subscribe
// { message: <id> }  -> notifies everyone who may read that chat (the members of its circle), except the author.
//                       Once per message. Never sent to the list owner.
// { news: <id> }     -> notifies every device except the author's. Only the admin who wrote the note, once per note.
// { feedback: <id> } -> notifies the admins' devices (not the writer's own). Only the device that wrote the ticket,
//                       once per fresh ticket (028). Says only the kind, never the text.
// { dm: <id> }       -> notifies the other person of a chat of two (031). Only the author, once per fresh message.
//                       An admin's test chat with themselves (032) notifies their own devices as a test message.
// A notice never contains the text of a message or note. Its words follow the reader's language (persons.lang).
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { generateVapidKeys, sendPush, type VapidKeys } from './webpush.ts';
import { chatNotice, dmNotice, feedbackNotice, langOf, newsNotice, type Notice } from './texts.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const SUBJECT = 'https://vitusalix.github.io/wunschliste/';
const PUSH_HOSTS = /^https:\/\/([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//;
const MAX_AGE_MS = 10 * 60 * 1000;

type Sub = { id: string; person_id: string; endpoint: string; p256dh: string; auth: string };
type Payload = Notice & { url: string; tag: string };

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

// New API keys first; the legacy ones only as fallback (they are switched off at the end of 2026).
function apiKey(newName: string, legacyName: string): string {
  try {
    const keys = JSON.parse(Deno.env.get(newName) || '{}');
    if (keys.default) return keys.default;
  } catch {
    // fall through
  }
  return Deno.env.get(legacyName) ?? '';
}

// deno-lint-ignore no-explicit-any
async function vapidKeys(admin: any): Promise<VapidKeys> {
  const read = () => admin.from('push_config').select('public_key, private_jwk').eq('id', 1).maybeSingle();
  let { data } = await read();
  if (!data) {
    // First use: create the key pair here on the server; it never leaves it.
    const fresh = await generateVapidKeys();
    await admin.from('push_config').upsert(
      { id: 1, public_key: fresh.publicKey, private_jwk: fresh.privateJwk },
      { onConflict: 'id', ignoreDuplicates: true },
    );
    ({ data } = await read());
    if (!data) throw new Error('push keys missing');
  }
  return { publicKey: data.public_key, privateJwk: data.private_jwk };
}

// A push topic has at most 32 characters; one per chat, so a waiting notice is only replaced by one of the same chat.
async function topicOf(text: string): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return [...hash.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function must<T>({ data, error }: { data: T | null; error: unknown }): T {
  if (error) throw error;
  return data as T;
}

// Names and languages of these people.
// deno-lint-ignore no-explicit-any
async function people(admin: any, ids: string[]) {
  const rows = must(await admin.from('persons').select('id, display_name, lang').in('id', [...new Set(ids)])) as
    { id: string; display_name: string; lang: string }[];
  return {
    name: (id: string) => rows.find((p) => p.id === id)?.display_name,
    lang: (id: string) => langOf(rows.find((p) => p.id === id)?.lang),
  };
}

// Sends to the push services we know, and forgets subscriptions that are gone.
// deno-lint-ignore no-explicit-any
async function deliver(admin: any, subs: Sub[], payloadFor: (person: string) => Payload, topic: string) {
  const keys = await vapidKeys(admin);
  const gone: string[] = [];
  let sent = 0;
  await Promise.all(subs.filter((s) => PUSH_HOSTS.test(s.endpoint)).map(async (sub) => {
    try {
      const status = await sendPush(sub, payloadFor(sub.person_id), keys, SUBJECT, topic);
      console.log('push status', status, new URL(sub.endpoint).hostname);
      if (status === 404 || status === 410) gone.push(sub.id);
      else if (status >= 200 && status < 300) sent += 1;
    } catch (error) {
      console.warn('push failed', String(error));
    }
  }));
  if (gone.length) await admin.from('push_subscriptions').delete().in('id', gone);
  return { sent, removed: gone.length };
}

// deno-lint-ignore no-explicit-any
async function chatPush(admin: any, me: string, id: string) {
  // Only the author may trigger it, only for a fresh message, and only once.
  const message = must(await admin.from('messages').select('id, list_owner_id, author_id, circle_id, created_at, audio_path')
    .eq('id', id).maybeSingle()) as
    { id: string; list_owner_id: string; author_id: string; circle_id: string; created_at: string; audio_path: string | null } | null;
  if (!message || message.author_id !== me) return json({ error: 'not your message' }, 403);
  if (Date.now() - new Date(message.created_at).getTime() > MAX_AGE_MS) return json({ sent: 0, reason: 'old' });
  const { error: claimError } = await admin.from('push_sent').insert({ message_id: message.id });
  if (claimError) return json({ sent: 0, reason: 'already sent' });

  // Recipients: the members of the message's circle, minus the owner and the author (same rule as reading it).
  const owner = message.list_owner_id;
  const circle = message.circle_id;
  const members = must(await admin.from('circle_members').select('person_id').eq('circle_id', circle)) as
    { person_id: string }[];
  if (!members.some((m) => m.person_id === owner)) return json({ sent: 0 });
  const recipients = [...new Set(members.map((m) => m.person_id))]
    .filter((id) => id !== owner && id !== message.author_id);
  if (!recipients.length) return json({ sent: 0 });
  const subs = must(await admin.from('push_subscriptions').select('id, person_id, endpoint, p256dh, auth')
    .in('person_id', recipients)) as Sub[];
  if (!subs.length) return json({ sent: 0 });

  const who = await people(admin, [owner, message.author_id, ...subs.map((s) => s.person_id)]);
  // The circle's name only for those who have more than one chat about this owner themselves:
  // nobody may learn from a notice that the owner is in circles they do not know.
  const ownerCircles = must(await admin.from('circle_members').select('circle_id').eq('person_id', owner)) as
    { circle_id: string }[];
  const shared = must(await admin.from('circle_members').select('person_id')
    .in('circle_id', ownerCircles.map((c) => c.circle_id)).in('person_id', recipients)) as { person_id: string }[];
  const several = new Set(shared.map((s) => s.person_id).filter((id, i, all) => all.indexOf(id) !== i));
  let circleName = '';
  if (several.size) {
    const found = must(await admin.from('circles').select('name').eq('id', circle).maybeSingle()) as { name: string } | null;
    circleName = found?.name ?? '';
  }
  const payloadFor = (person: string): Payload => ({
    ...chatNotice(who.lang(person), who.name(owner), who.name(message.author_id), several.has(person) ? circleName : '',
      !!message.audio_path),
    url: `#/p/${owner}/chat/${circle}`,
    tag: `chat-${owner}-${circle}`,
  });
  return json(await deliver(admin, subs, payloadFor, await topicOf(`${owner}/${circle}`)));
}

// deno-lint-ignore no-explicit-any
async function newsPush(admin: any, me: string, id: string) {
  // Only the admin who wrote it, only for a fresh note, and only once (pushed_at).
  const mine = must(await admin.from('persons').select('is_admin').eq('id', me).maybeSingle()) as { is_admin: boolean } | null;
  const note = must(await admin.from('news').select('id, author_id, created_at').eq('id', id).maybeSingle()) as
    { id: string; author_id: string | null; created_at: string } | null;
  if (!mine?.is_admin || !note || note.author_id !== me) return json({ error: 'not your news' }, 403);
  if (Date.now() - new Date(note.created_at).getTime() > MAX_AGE_MS) return json({ sent: 0, reason: 'old' });
  const claimed = must(await admin.from('news').update({ pushed_at: new Date().toISOString() })
    .eq('id', note.id).is('pushed_at', null).select('id')) as { id: string }[];
  if (!claimed.length) return json({ sent: 0, reason: 'already sent' });

  // Everyone may read news (026), so every device gets it, except the author's own.
  const subs = must(await admin.from('push_subscriptions').select('id, person_id, endpoint, p256dh, auth')
    .neq('person_id', me)) as Sub[];
  if (!subs.length) return json({ sent: 0 });
  const who = await people(admin, [me, ...subs.map((s) => s.person_id)]);
  const payloadFor = (person: string): Payload => ({ ...newsNotice(who.lang(person), who.name(me)), url: '#/neuigkeiten', tag: 'news' });
  return json(await deliver(admin, subs, payloadFor, await topicOf('news')));
}

// deno-lint-ignore no-explicit-any
async function dmPush(admin: any, me: string, id: string) {
  // Only the author, only for a fresh message, and only once (pushed_at).
  const message = must(await admin.from('direct_messages').select('id, author_id, to_id, created_at, audio_path')
    .eq('id', id).maybeSingle()) as
    { id: string; author_id: string; to_id: string; created_at: string; audio_path: string | null } | null;
  if (!message || message.author_id !== me) return json({ error: 'not your message' }, 403);
  if (Date.now() - new Date(message.created_at).getTime() > MAX_AGE_MS) return json({ sent: 0, reason: 'old' });
  const claimed = must(await admin.from('direct_messages').update({ pushed_at: new Date().toISOString() })
    .eq('id', message.id).is('pushed_at', null).select('id')) as { id: string }[];
  if (!claimed.length) return json({ sent: 0, reason: 'already sent' });

  // Only the other person of the chat reads it, so only their devices (in a test chat: one's own).
  const subs = must(await admin.from('push_subscriptions').select('id, person_id, endpoint, p256dh, auth')
    .eq('person_id', message.to_id)) as Sub[];
  if (!subs.length) return json({ sent: 0 });
  const who = await people(admin, [me, message.to_id]);
  const payloadFor = (person: string): Payload => ({
    ...dmNotice(who.lang(person), who.name(me), !!message.audio_path, message.to_id === me),
    url: `#/dm/${me}`,
    tag: `dm-${me}`,
  });
  return json(await deliver(admin, subs, payloadFor, await topicOf(`dm/${me}/${message.to_id}`)));
}

// deno-lint-ignore no-explicit-any
async function feedbackPush(asUser: any, admin: any, me: string, id: string) {
  // Asked as the device that wrote it: the kind once for an own fresh ticket (028), otherwise nothing.
  const kind = must(await asUser.rpc('feedback_push_take', { ticket: id })) as string | null;
  if (!kind) return json({ sent: 0, reason: 'already sent' });
  const admins = must(await admin.from('persons').select('id').eq('is_admin', true)) as { id: string }[];
  const ids = admins.map((a) => a.id).filter((a) => a !== me);
  if (!ids.length) return json({ sent: 0 });
  const subs = must(await admin.from('push_subscriptions').select('id, person_id, endpoint, p256dh, auth')
    .in('person_id', ids)) as Sub[];
  if (!subs.length) return json({ sent: 0 });
  const who = await people(admin, subs.map((s) => s.person_id));
  const payloadFor = (person: string): Payload => ({
    ...feedbackNotice(who.lang(person), kind), url: '#/admin/rueckmeldungen', tag: 'feedback',
  });
  return json(await deliver(admin, subs, payloadFor, await topicOf('feedback')));
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const asUser = createClient(url, apiKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'), {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
      auth: { persistSession: false },
    });
    const { data: { user } } = await asUser.auth.getUser();
    if (!user) return json({ error: 'not signed in' }, 401);
    const { data: device } = await asUser.from('devices').select('person_id').eq('user_id', user.id).maybeSingle();
    if (!device) return json({ error: 'unknown person' }, 403);

    const admin = createClient(url, apiKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { persistSession: false },
    });
    const body = await req.json();
    if (body?.key === true) return json({ publicKey: (await vapidKeys(admin)).publicKey });
    if (typeof body?.message === 'string') return await chatPush(admin, device.person_id, body.message);
    if (typeof body?.news === 'string') return await newsPush(admin, device.person_id, body.news);
    if (typeof body?.feedback === 'string') return await feedbackPush(asUser, admin, device.person_id, body.feedback);
    if (typeof body?.dm === 'string') return await dmPush(admin, device.person_id, body.dm);
    return json({ error: 'bad request' }, 400);
  } catch (error) {
    return json({ error: String((error as Error)?.message ?? error) }, 502);
  }
});
