// Push notices for the givers' chat.
// { key: true }      -> { publicKey } so a device can subscribe
// { message: <id> }  -> notifies everyone who may read that chat, except the author. Once per message.
// Never sent to the list owner, and the notice never contains the message text.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { generateVapidKeys, sendPush, type VapidKeys } from './webpush.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const SUBJECT = 'https://vitusalix.github.io/wunschliste/';
const PUSH_HOSTS = /^https:\/\/([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//;
const MAX_AGE_MS = 10 * 60 * 1000;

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

function must<T>({ data, error }: { data: T | null; error: unknown }): T {
  if (error) throw error;
  return data as T;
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
    if (typeof body?.message !== 'string') return json({ error: 'bad request' }, 400);

    // Only the author may trigger it, only for a fresh message, and only once.
    const message = must(await admin.from('messages').select('id, list_owner_id, author_id, created_at')
      .eq('id', body.message).maybeSingle()) as
      { id: string; list_owner_id: string; author_id: string; created_at: string } | null;
    if (!message || message.author_id !== device.person_id) return json({ error: 'not your message' }, 403);
    if (Date.now() - new Date(message.created_at).getTime() > MAX_AGE_MS) return json({ sent: 0, reason: 'old' });
    const { error: claimError } = await admin.from('push_sent').insert({ message_id: message.id });
    if (claimError) return json({ sent: 0, reason: 'already sent' });

    // Recipients: everyone sharing a circle with the list owner, minus the owner and the author.
    const owner = message.list_owner_id;
    const circles = must(await admin.from('circle_members').select('circle_id').eq('person_id', owner)) as
      { circle_id: string }[];
    if (!circles.length) return json({ sent: 0 });
    const members = must(await admin.from('circle_members').select('person_id')
      .in('circle_id', circles.map((c) => c.circle_id))) as { person_id: string }[];
    const recipients = [...new Set(members.map((m) => m.person_id))]
      .filter((id) => id !== owner && id !== message.author_id);
    if (!recipients.length) return json({ sent: 0 });
    const subs = must(await admin.from('push_subscriptions').select('id, endpoint, p256dh, auth')
      .in('person_id', recipients)) as { id: string; endpoint: string; p256dh: string; auth: string }[];
    if (!subs.length) return json({ sent: 0 });

    const people = must(await admin.from('persons').select('id, display_name').in('id', [owner, message.author_id])) as
      { id: string; display_name: string }[];
    const name = (id: string) => people.find((p) => p.id === id)?.display_name ?? 'Jemand';
    const payload = {
      title: `Chat zu ${name(owner)}`,
      body: `${name(message.author_id)} hat geschrieben.`,
      url: `#/p/${owner}/chat`,
      tag: `chat-${owner}`,
    };
    const keys = await vapidKeys(admin);
    const topic = owner.replace(/-/g, '');
    const gone: string[] = [];
    let sent = 0;
    await Promise.all(subs.filter((s) => PUSH_HOSTS.test(s.endpoint)).map(async (sub) => {
      try {
        const status = await sendPush(sub, payload, keys, SUBJECT, topic);
        if (status === 404 || status === 410) gone.push(sub.id);
        else if (status >= 200 && status < 300) sent += 1;
        else console.warn('push rejected', status, new URL(sub.endpoint).hostname);
      } catch (error) {
        console.warn('push failed', String(error));
      }
    }));
    if (gone.length) await admin.from('push_subscriptions').delete().in('id', gone);
    return json({ sent, removed: gone.length });
  } catch (error) {
    return json({ error: String((error as Error)?.message ?? error) }, 502);
  }
});
