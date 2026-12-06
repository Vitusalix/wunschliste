// Supabase client, sign-in and invite handling.
import { SUPABASE_URL, SUPABASE_KEY, SUPABASE_JS } from './config.js';
import { watchedFetch } from './errors.js';

const { createClient } = await import(SUPABASE_JS);

// `?as=name` keeps a separate sign-in per name on one device (e.g. a parent managing a child's list).
const profile = new URLSearchParams(location.search).get('as');
export const suffix = profile ? `-${profile.replace(/[^a-z0-9]/gi, '').slice(0, 20)}` : '';
const CODE_KEY = `wunschliste-code${suffix}`;

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  global: { fetch: watchedFetch }, // failed calls are reported without content (js/errors.js)
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    storageKey: `wunschliste-auth${suffix}`,
  },
});

export async function ensureSession() {
  const { data } = await sb.auth.getSession();
  if (data.session) return data.session;
  const { data: created, error } = await sb.auth.signInAnonymously();
  if (error) throw error;
  return created.session;
}

// The person behind this device, or null if this device has no invite yet.
export async function loadMe() {
  const { data: sessionData } = await sb.auth.getSession();
  const user = sessionData.session?.user;
  if (!user) return null;
  const { data: device, error } = await sb.from('devices').select('person_id').eq('user_id', user.id).maybeSingle();
  if (error) throw error;
  if (!device) return null;
  const { data: person, error: personError } = await sb
    .from('persons').select('id, display_name, is_admin').eq('id', device.person_id).single();
  if (personError) throw personError;
  return person;
}

export function normalizeCode(code) {
  return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function formatCode(code) {
  return normalizeCode(code).replace(/(.{4})(?=.)/g, '$1-');
}

// Accepts a full invite link or just the code.
export function extractCode(text) {
  const match = String(text || '').match(/[#&?]k=([A-Za-z0-9-]+)/);
  return normalizeCode(match ? match[1] : text);
}

export async function claimCode(code) {
  await ensureSession();
  const { error } = await sb.rpc('claim_invite', { code: normalizeCode(code) });
  if (error) throw error;
  localStorage.setItem(CODE_KEY, normalizeCode(code));
}

export function savedCode() {
  return localStorage.getItem(CODE_KEY);
}

export async function bootstrap(name, circleName) {
  await ensureSession();
  const { error } = await sb.rpc('bootstrap', { admin_name: name, circle_name: circleName });
  if (error) throw error;
}

export function inviteLink(code) {
  const base = location.href.split('#')[0].split('?')[0];
  return `${base}#k=${formatCode(code)}`;
}
