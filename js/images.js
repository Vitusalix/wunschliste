// Optional wish pictures: shrink on the phone, store in the private bucket, show via short-lived links.
import { sb } from './supa.js';

const BUCKET = 'wish-images';
const MAX_SIDE = 1000;
const urlCache = new Map();

async function shrink(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('image encode failed'))), 'image/jpeg', 0.82);
  });
}

export async function uploadImage(file, personId) {
  const blob = await shrink(file);
  const path = `${personId}/${crypto.randomUUID()}.jpg`;
  const { error } = await sb.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg' });
  if (error) throw error;
  return path;
}

export async function removeImage(path) {
  if (!path) return;
  urlCache.delete(path);
  await sb.storage.from(BUCKET).remove([path]);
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
  if (cached && cached.expires > Date.now()) {
    img.src = cached.url;
  } else {
    imageUrl(path).then((url) => { img.src = url; }).catch(() => img.remove());
  }
  return img;
}
