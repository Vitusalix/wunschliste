// Translates the texts a person is saving between German and English: { texts: [{ id, text }] } -> { texts: { id: … } }
// or { error: code }. Nothing is read from the database except who is asking, nothing is stored, and no text is logged,
// only what kind of error it was. The key is the secret ANTHROPIC_API_KEY of this project (the same as sort-list).
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import Anthropic from 'npm:@anthropic-ai/sdk@1.14.0';
import { buildRequest, checkTexts, errorCode, LIMITS, makeLimiter, readAnswer } from './request.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
// Saving waits for this (js/translate.js gives up a little later and saves without a translation).
const TIMEOUT_MS = 15_000;
const allowed = makeLimiter(40, 300, 10 * 60_000);

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

// New publishable key first; the legacy anon key only as fallback.
function publishableKey(): string {
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '{}');
    if (keys.default) return keys.default;
  } catch {
    // fall through
  }
  return Deno.env.get('SUPABASE_ANON_KEY') ?? '';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'bad_request' }, 405);
  try {
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, publishableKey(), {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
      auth: { persistSession: false },
    });
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return json({ error: 'not signed in' }, 401);
    const { data: device } = await sb.from('devices').select('person_id').eq('user_id', user.id).maybeSingle();
    if (!device) return json({ error: 'unknown person' }, 403);

    if (Number(req.headers.get('content-length') ?? 0) > LIMITS.body) return json({ error: 'too_long' });
    const checked = checkTexts(await req.json().catch(() => null));
    if ('error' in checked) return json({ error: checked.error });

    const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
    if (!apiKey) return json({ error: 'setup' });
    if (!allowed(device.person_id, Date.now())) return json({ error: 'limit' });

    const client = new Anthropic({ apiKey, timeout: TIMEOUT_MS, maxRetries: 1 });
    const message = await client.messages.create(buildRequest(checked.texts));
    return json(readAnswer(message, checked.texts));
  } catch (error) {
    // deno-lint-ignore no-explicit-any
    const e = error as any;
    const code = errorCode(e, Anthropic as unknown as Record<string, unknown>);
    console.error('translate failed:', code, e?.status ?? '', e?.error?.error?.type ?? '');
    return json({ error: code });
  }
});
