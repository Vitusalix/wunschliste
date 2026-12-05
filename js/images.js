// Pictures of wishes and of gift ideas: shrink on the phone, store in a private bucket, show via short-lived links.
// Wish pictures lie in "<person>/<file>" (wish-images, the owner reads along); pictures of ideas in
// "<circle>/<gifted person>/<who added it>/<file>" (gift-images, never readable by the gifted person, 016_gifts.sql).
import { sb } from './supa.js';
import { h } from './ui.js';
import { t } from './i18n.js';

export const bucketOf = (path) => (String(path).split('/').length === 4 ? 'gift-images' : 'wish-images');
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

// folder: the own person id for a wish, "<circle>/<gifted person>/<own id>" for an idea.
export async function uploadImage(file, folder) {
  const blob = await shrink(file);
  const path = `${folder}/${crypto.randomUUID()}.jpg`;
  const { error } = await sb.storage.from(bucketOf(path)).upload(path, blob, { contentType: 'image/jpeg' });
  if (error) throw error;
  return path;
}

export async function removeImages(paths) {
  const list = paths.filter(Boolean);
  if (!list.length) return;
  list.forEach((p) => urlCache.delete(p));
  for (const bucket of new Set(list.map(bucketOf))) {
    await sb.storage.from(bucket).remove(list.filter((p) => bucketOf(p) === bucket));
  }
}

export async function imageUrl(path) {
  const cached = urlCache.get(path);
  if (cached && cached.expires > Date.now()) return cached.url;
  const { data, error } = await sb.storage.from(bucketOf(path)).createSignedUrl(path, 3600);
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
  return h('button', { class: 'wish-cover', type: 'button', 'aria-label': t('Bilder ansehen'), onClick: () => onOpen(paths, 0) },
    wishImage(paths[0]),
    paths.length > 1 ? h('span', { class: 'cover-count' }, `+${paths.length - 1}`) : null);
}
