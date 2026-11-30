// Talks to the link-preview Edge Function: shop link -> title, price, picture.
import { sb } from './supa.js';
import { personal } from './ownlink.js';

const cache = new Map();

export function findUrl(text) {
  const match = String(text || '').match(/https?:\/\/[^\s<>"']+/i);
  if (match) return match[0].replace(/[),.;!?]+$/, '');
  const bare = String(text || '').match(/\b(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:de|com|at|ch|eu|net|org|shop|store)\/\S*/i);
  return bare ? `https://${bare[0].replace(/[),.;!?]+$/, '')}` : null;
}

// { title, price, image, site } or null if the shop gave nothing back.
export async function fetchPreview(url) {
  if (personal(url)) return null; // never ask a shop about a link that signs people in
  if (cache.has(url)) return cache.get(url);
  const { data, error } = await sb.functions.invoke('link-preview', { body: { url } });
  if (error || !data || data.error) return null;
  cache.set(url, data);
  return data;
}

// Downloads the shop picture through our function (shops block direct browser access).
export async function fetchImageFile(imageUrl) {
  if (personal(imageUrl)) return null;
  const { data, error } = await sb.functions.invoke('link-preview', { body: { image: imageUrl } });
  if (error || !(data instanceof Blob) || data.size < 500) return null;
  return new File([data], 'shop-bild', { type: data.type || 'application/octet-stream' });
}
