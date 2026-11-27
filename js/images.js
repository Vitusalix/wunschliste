// Wish pictures: shrink on the phone, store in the private bucket, show via short-lived links.
import { sb } from './supa.js';
import { h } from './ui.js';

const BUCKET = 'wish-images';
const MAX_SIDE = 1200;
export const MAX_IMAGES = 6;
const urlCache = new Map();

// Pictures of a wish (older rows may still use the single image_path column).
export function pathsOf(wish) {
  if (wish?.image_paths?.length) return wish.image_paths;
  return wish?.image_path ? [wish.image_path] : [];
}

async function shrink(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('image encode failed'))), 'image/jpeg', 0.84);
  });
}

export async function uploadImage(file, personId) {
  const blob = await shrink(file);
  const path = `${personId}/${crypto.randomUUID()}.jpg`;
  const { error } = await sb.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg' });
  if (error) throw error;
  return path;
}

export async function removeImages(paths) {
  const list = paths.filter(Boolean);
  if (!list.length) return;
  list.forEach((p) => urlCache.delete(p));
  await sb.storage.from(BUCKET).remove(list);
}

export async function imageUrl(path) {
  const cached = urlCache.get(path);
  if (cached && cached.expires > Date.now()) return cached.url;
  const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(path, 3600);
  if (error) throw error;
  urlCache.set(path, { url: data.signedUrl, expires: Date.now() + 50 * 60 * 1000 });
  return data.signedUrl;
}

// <img> that loads its signed URL by itself.
export function wishImage(path, className = 'wish-img') {
  const img = document.createElement('img');
  img.className = className;
  img.alt = '';
  const cached = urlCache.get(path);
  if (cached && cached.expires > Date.now()) img.src = cached.url;
  else imageUrl(path).then((url) => { img.src = url; }).catch(() => img.remove());
  return img;
}

// First picture of a wish with a "+n" badge; tapping opens the gallery.
export function wishCover(wish, onOpen) {
  const paths = pathsOf(wish);
  if (!paths.length) return null;
  return h('button', { class: 'wish-cover', type: 'button', 'aria-label': 'Bilder ansehen', onClick: () => onOpen(paths, 0) },
    wishImage(paths[0]),
    paths.length > 1 ? h('span', { class: 'cover-count' }, `+${paths.length - 1}`) : null);
}
