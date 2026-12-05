// Profile photos (019_photos.sql): private bucket person-photos, "<person>/<file>.jpg", shown via short-lived links
// to whoever shares a circle. Only the person sets or removes their own photo.
import { sb } from './supa.js';
import { setPhotoSource } from './ui.js';
import { state, loadAll } from './store.js';

const BUCKET = 'person-photos';
const urls = new Map();

export async function photoUrl(path) {
  const cached = urls.get(path);
  if (cached && cached.expires > Date.now()) return cached.url;
  const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(path, 3600);
  if (error) throw error;
  urls.set(path, { url: data.signedUrl, expires: Date.now() + 50 * 60 * 1000 });
  return data.signedUrl;
}
setPhotoSource(photoUrl);

const must = ({ error }) => { if (error) throw error; };

// blob: the square jpeg from the crop sheet. The old file goes only after the new one is set.
export async function setMyPhoto(blob) {
  const old = state.me.photo_path;
  const path = `${state.me.id}/${crypto.randomUUID()}.jpg`;
  must(await sb.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg' }));
  try {
    must(await sb.rpc('set_my_photo', { path }));
  } catch (e) {
    await sb.storage.from(BUCKET).remove([path]);
    throw e;
  }
  if (old) await sb.storage.from(BUCKET).remove([old]);
  await loadAll();
}

export async function removeMyPhoto() {
  const old = state.me.photo_path;
  must(await sb.rpc('set_my_photo', { path: null }));
  if (old) { urls.delete(old); await sb.storage.from(BUCKET).remove([old]); }
  await loadAll();
}
