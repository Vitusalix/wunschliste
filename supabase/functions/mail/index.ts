// Mails, for six things only. Addresses are never logged and never sent back to a device.
// { action: 'code', address, lang }            -> a 6-digit code to the own new address (any signed-in person)
// { action: 'invite', code, addresses, lang }  -> the group link to up to 10 typed-in addresses (admin of that circle; not stored)
// { action: 'announce', event }          -> "something new" to the circle of a new event (admin, once per event)
// { action: 'remind' }                   -> the reminders due today, and to the admins the errors since the last time (021),
//                                           only if there were any; needs no sign-in, because each goes out only once anyway.
//                                           The same daily run removes chat recordings no message points to (030).
// { action: 'feedback', ticket }         -> "new feedback" to the admins, once per ticket, only by the device that wrote it (021)
// The account: secrets SMTP_USER and SMTP_PASS (a Gmail app password), set by hand in Supabase, never in the repo.
// Language: code and invitation as the device asks (its own language, or the one picked for the invitation); announcements
// and reminders in the language of each address (020 mail_langs). Unknown, or without 020 on the server: German.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { cleanAddress, isAddress, type Mail, sendMails } from './smtp.ts';
import { announceMail, berlinDay, codeMail, groupLink, inviteMail, remindMail } from './texts.ts';
import { type Lang, pickLang } from './words.ts';
import { type ErrorLine, errorsMail, feedbackMail } from './admin.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

// New API keys first; the legacy ones only as fallback (as in notify).
function apiKey(newName: string, legacyName: string): string {
  try {
    const keys = JSON.parse(Deno.env.get(newName) || '{}');
    if (keys.default) return keys.default;
  } catch {
    // fall through
  }
  return Deno.env.get(legacyName) ?? '';
}

async function send(mails: Mail[]): Promise<number> {
  if (!mails.length) return 0;
  const user = (Deno.env.get('SMTP_USER') ?? '').trim().toLowerCase();
  const pass = (Deno.env.get('SMTP_PASS') ?? '').replace(/\s+/g, '');
  if (!user || !pass) throw new Error('mail not set up');
  const conn = await Deno.connectTls({ hostname: 'smtp.gmail.com', port: 465 });
  const results = await sendMails(conn, { user, pass, fromName: 'Wunschliste', helo: 'wunschliste' }, mails);
  const sent = results.filter(Boolean).length;
  console.log('mail', sent, 'of', mails.length);
  return sent;
}

// The language of each address; an empty map (so German) if the server does not know mail_langs yet.
// deno-lint-ignore no-explicit-any
async function langsOf(admin: any, mails: string[]): Promise<Map<string, Lang>> {
  if (!mails.length) return new Map();
  const { data, error } = await admin.rpc('mail_langs', { mails });
  if (error) { console.warn('mail_langs failed', error.code); return new Map(); }
  return new Map((data as { mail: string; lang: string }[]).map((r) => [r.mail, pickLang(r.lang)]));
}

// deno-lint-ignore no-explicit-any
async function adminAddresses(admin: any): Promise<{ mail: string; lang: string }[]> {
  const { data, error } = await admin.rpc('mail_admin_addresses');
  if (error) { console.warn('mail_admin_addresses failed', error.code); return []; } // 021 not on the server yet
  return data as { mail: string; lang: string }[];
}

// Recordings no chat message points to any more (030), a day old at least; nothing before 030 is on the server.
// The database may not delete stored files itself, so this daily run does it through the Storage API.
// deno-lint-ignore no-explicit-any
async function audioCleanup(admin: any): Promise<number> {
  const { data, error } = await admin.rpc('chat_audio_orphans');
  if (error) { console.warn('chat_audio_orphans failed', error.code); return 0; }
  const paths = data as string[];
  if (!paths.length) return 0;
  const { data: gone, error: removeError } = await admin.storage.from('chat-audio').remove(paths);
  if (removeError) { console.warn('chat audio cleanup failed', removeError.message); return 0; }
  return (gone ?? []).length;
}

// The errors since the last daily mail, to the admins; nothing when there were none (or 021 is not on the server yet).
// deno-lint-ignore no-explicit-any
async function errorDigest(admin: any, today: ReturnType<typeof berlinDay>): Promise<number> {
  const { data, error } = await admin.rpc('mail_errors_take');
  if (error) { console.warn('mail_errors_take failed', error.code); return 0; }
  const errors = data as ErrorLine[];
  if (!errors.length) return 0;
  const admins = await adminAddresses(admin);
  return send(admins.map((a) => errorsMail(a.mail, errors, today, pickLang(a.lang))));
}

function must<T>({ data, error }: { data: T | null; error: unknown }): T {
  if (error) throw error;
  return data as T;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const admin = createClient(url, apiKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { persistSession: false },
    });
    const body = await req.json().catch(() => ({}));

    if (body?.action === 'remind') {
      const due = must(await admin.rpc('mail_reminders_take')) as { weeks: number; mail: string }[];
      const langs = await langsOf(admin, due.map((d) => d.mail));
      const today = berlinDay();
      const sent = await send(due.map((d) => remindMail(d.mail, d.weeks, today, langs.get(d.mail))));
      return json({ sent, errors: await errorDigest(admin, today), audio_removed: await audioCleanup(admin) });
    }

    // Everything else only for a signed-in device, and the database checks the rest as that device.
    const asUser = createClient(url, apiKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'), {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
      auth: { persistSession: false },
    });
    const { data: { user } } = await asUser.auth.getUser();
    if (!user) return json({ error: 'not signed in' }, 401);

    if (body?.action === 'code') {
      const address = cleanAddress(body.address);
      if (!isAddress(address)) return json({ error: 'bad address' }, 400);
      const code = must(await admin.rpc('mail_code_new', { uid: user.id, wanted: address })) as string | null;
      if (!code) return json({ error: 'too many' }, 429);
      const sent = await send([codeMail(address, code, berlinDay(), pickLang(body.lang))]);
      return sent ? json({ sent }) : json({ error: 'not sent' }, 502);
    }

    if (body?.action === 'invite') {
      const link = groupLink(body.code);
      const list = Array.isArray(body.addresses) ? body.addresses.map(cleanAddress) : [];
      const addresses = [...new Set(list as string[])];
      if (!link || !addresses.length || addresses.length > 10 || !addresses.every(isAddress)) {
        return json({ error: 'bad request' }, 400);
      }
      const allowed = must(await asUser.rpc('admin_invite_mail_allow', { code: body.code, n: addresses.length }));
      if (!allowed) return json({ error: 'too many' }, 429);
      const lang = pickLang(body.lang);
      return json({ sent: await send(addresses.map((to) => inviteMail(to, link, berlinDay(), lang))), of: addresses.length });
    }

    if (body?.action === 'feedback') {
      if (typeof body.ticket !== 'string') return json({ error: 'bad request' }, 400);
      const kind = must(await asUser.rpc('feedback_mail_take', { ticket: body.ticket })) as string | null;
      if (!kind) return json({ sent: 0, reason: 'already mailed' });
      const admins = await adminAddresses(admin);
      const today = berlinDay();
      return json({ sent: await send(admins.map((a) => feedbackMail(a.mail, kind, today, pickLang(a.lang)))) });
    }

    if (body?.action === 'announce') {
      if (typeof body.event !== 'string') return json({ error: 'bad request' }, 400);
      const first = must(await asUser.rpc('admin_event_announce', { event: body.event }));
      if (!first) return json({ sent: 0, reason: 'already announced' });
      const addresses = must(await admin.rpc('mail_event_addresses', { event: body.event })) as string[];
      const langs = await langsOf(admin, addresses);
      const today = berlinDay();
      return json({ sent: await send(addresses.map((to) => announceMail(to, today, langs.get(to)))) });
    }

    return json({ error: 'bad request' }, 400);
  } catch (error) {
    const text = String((error as Error)?.message ?? error);
    console.warn('mail failed', text.replace(/[^\s@]+@[^\s@]+/g, '<address>'));
    const known = ['mail not set up', 'admin only', 'unknown circle', 'unknown person', 'invalid link', 'bad address'];
    return json({ error: known.includes(text) ? text : 'failed' }, 502);
  }
});
