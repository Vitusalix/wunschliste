// Reads a shop page and returns title, price and picture for a wish.
// { url }   -> JSON { title, price, image, site }
// { image } -> the picture bytes (application/octet-stream) so the browser can shrink and store it.
// Only signed-in people of the wishlist may call it.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { amazonImage } from './shopimage.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) '
  + 'Chrome/131.0.0.0 Mobile Safari/537.36';
const PAGE_LIMIT = 1_500_000;
const IMAGE_LIMIT = 8_000_000;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

// Only public web addresses (no local or private networks).
function checkUrl(raw: string): URL {
  const url = new URL(raw);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('unsupported protocol');
  const host = url.hostname.toLowerCase();
  const blocked = host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')
    || host.includes(':') || host.startsWith('[')
    || /^(0|10|127)\./.test(host) || /^169\.254\./.test(host) || /^192\.168\./.test(host)
    || /^172\.(1[6-9]|2\d|3[01])\./.test(host) || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host);
  if (blocked) throw new Error('blocked host');
  return url;
}

async function fetchLimited(raw: string, limit: number, accept: string) {
  let url = checkUrl(raw);
  for (let hop = 0; hop < 6; hop++) {
    const res = await fetch(url, {
      redirect: 'manual',
      headers: { 'User-Agent': UA, Accept: accept, 'Accept-Language': 'de-DE,de;q=0.9,en;q=0.6' },
      signal: AbortSignal.timeout(9000),
    });
    const location = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && location) {
      await res.body?.cancel();
      url = checkUrl(new URL(location, url).href);
      continue;
    }
    const reader = res.body?.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.length;
      if (size >= limit) {
        await reader.cancel();
        break;
      }
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk.subarray(0, Math.min(chunk.length, size - offset)), offset);
      offset += chunk.length;
    }
    return { res, url, bytes };
  }
  throw new Error('too many redirects');
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', euro: '€', ndash: '–', mdash: '—' };
function decode(text: string) {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&([a-z]+);/gi, (all, name) => ENTITIES[name] ?? all)
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRe(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function meta(html: string, keys: string[]): string | null {
  for (const key of keys) {
    const k = escapeRe(key);
    const a = new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${k}["'][^>]*?content=["']([^"']*)["']`, 'i');
    const b = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*?(?:property|name|itemprop)=["']${k}["']`, 'i');
    const match = html.match(a) || html.match(b);
    if (match && match[1].trim()) return decode(match[1]);
  }
  return null;
}

// deno-lint-ignore no-explicit-any
function findProduct(html: string): any {
  const scripts = html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const [, body] of scripts) {
    try {
      const data = JSON.parse(body.trim());
      const queue = Array.isArray(data) ? [...data] : [data];
      while (queue.length) {
        const item = queue.shift();
        if (!item || typeof item !== 'object') continue;
        if (Array.isArray(item['@graph'])) queue.push(...item['@graph']);
        const type = item['@type'];
        if (type === 'Product' || (Array.isArray(type) && type.includes('Product'))) return item;
      }
    } catch {
      // ignore broken JSON-LD
    }
  }
  return null;
}

// deno-lint-ignore no-explicit-any
function firstImage(value: any): string | null {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return firstImage(value[0]);
  return value.url || value.contentUrl || null;
}

function formatPrice(amount: unknown, currency: unknown): string | null {
  const num = Number(String(amount ?? '').replace(/[^\d.,]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  if (!Number.isFinite(num) || num <= 0) return null;
  const cur = String(currency || 'EUR').toUpperCase();
  try {
    return new Intl.NumberFormat('de-DE', { style: 'currency', currency: cur }).format(num);
  } catch {
    return `${num.toFixed(2).replace('.', ',')} ${cur}`;
  }
}

function titleFromUrl(url: URL): string | null {
  const amazon = url.pathname.match(/\/([^/]+)\/dp\//);
  const candidates = amazon ? [amazon[1]] : url.pathname.split('/').reverse();
  for (const part of candidates) {
    const clean = decodeURIComponent(part).replace(/\.[a-z]{2,5}$/i, '').replace(/[-_+]+/g, ' ').trim();
    if (clean.split(' ').length >= 2 && /[a-zäöü]{3}/i.test(clean) && !/^\d+$/.test(clean)) return clean;
  }
  return null;
}

function cleanTitle(title: string, host: string): string {
  const site = host.replace(/^www\./, '').split('.').slice(-2, -1)[0] || '';
  let result = title
    .replace(/\s*[:|–—-]?\s*(?:jetzt\s+)?(?:online\s+)?(?:kaufen|bestellen)\b.*$/i, '')
    .replace(/^["„“']+|["“”']+$/g, '')
    .replace(/["„“”]/g, '')
    .trim();
  const parts = result.split(/\s[|–—]\s|\s:\s/);
  if (parts.length > 1 && parts[0].length >= 6) result = parts[0];
  const dash = result.split(' - ');
  if (dash.length > 1 && site && dash[dash.length - 1].toLowerCase().includes(site)) result = dash.slice(0, -1).join(' - ');
  return result.slice(0, 120).trim();
}

async function preview(raw: string) {
  const { res, url, bytes } = await fetchLimited(raw, PAGE_LIMIT, 'text/html,application/xhtml+xml');
  const type = res.headers.get('content-type') || '';
  const charset = /charset=([\w-]+)/i.exec(type)?.[1] || 'utf-8';
  let html = '';
  try { html = new TextDecoder(charset).decode(bytes); } catch { html = new TextDecoder().decode(bytes); }
  const product = type.includes('html') || type === '' ? findProduct(html) : null;
  const offers = Array.isArray(product?.offers) ? product.offers[0] : product?.offers;

  const rawTitle = meta(html, ['og:title', 'twitter:title']) || (product?.name ? decode(String(product.name)) : null)
    || (html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] ? decode(html.match(/<title[^>]*>([^<]+)<\/title>/i)![1]) : null);
  const looksBlocked = !res.ok || !rawTitle
    || /captcha|access denied|zugriff verweigert|nicht gefunden|not found|\b404\b|just a moment|sicherheits-?check|security check|attention required|are you a robot|robot check/i
      .test(rawTitle);
  const title = looksBlocked ? titleFromUrl(url) : cleanTitle(rawTitle!, url.hostname);

  const price = formatPrice(
    meta(html, ['product:price:amount', 'og:price:amount', 'price']) ?? offers?.price ?? offers?.lowPrice,
    meta(html, ['product:price:currency', 'og:price:currency', 'priceCurrency']) ?? offers?.priceCurrency,
  );
  let image = meta(html, ['og:image:secure_url', 'og:image', 'twitter:image', 'twitter:image:src'])
    || firstImage(product?.image)
    || html.match(/<link[^>]+rel=["']image_src["'][^>]*href=["']([^"']+)["']/i)?.[1]
    || (looksBlocked ? null : amazonImage(html, url.hostname));
  if (image) {
    try { image = new URL(decode(image), url).href; } catch { image = null; }
  }
  return { title: title || null, price, image, site: url.hostname.replace(/^www\./, '') };
}

async function proxyImage(raw: string) {
  const { res, bytes } = await fetchLimited(raw, IMAGE_LIMIT, 'image/avif,image/webp,image/*;q=0.8');
  const type = res.headers.get('content-type') || '';
  if (!res.ok || !type.startsWith('image/') || type.includes('svg')) return json({ error: 'no image' }, 422);
  return new Response(bytes, {
    headers: { ...CORS, 'Content-Type': 'application/octet-stream', 'X-Image-Type': type, 'Cache-Control': 'no-store' },
  });
}

// New publishable key first; the legacy anon key only as fallback (legacy keys end with 2026).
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
  try {
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, publishableKey(), {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
      auth: { persistSession: false },
    });
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return json({ error: 'not signed in' }, 401);
    const { data: device } = await sb.from('devices').select('person_id').eq('user_id', user.id).maybeSingle();
    if (!device) return json({ error: 'unknown person' }, 403);

    const body = await req.json();
    if (typeof body?.image === 'string') return await proxyImage(body.image);
    if (typeof body?.url === 'string') return json(await preview(body.url));
    return json({ error: 'bad request' }, 400);
  } catch (error) {
    return json({ error: String((error as Error)?.message ?? error) }, 502);
  }
});
