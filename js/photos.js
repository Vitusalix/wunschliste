// Profile photos (019_photos.sql): private bucket person-photos, "<person>/<file>.jpg", shown via short-lived links
// to whoever shares a circle. The person sets or removes their own photo; for a child a caretaker or an admin does (025).
import { sb } from './supa.js';
import { setPhotoSource } from './ui.js';
import { state, loadAll, person } from './store.js';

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

// The photo of me, or of a child (025: in the child's folder, set_my_photo with child).
const argsFor = (id, path) => (id === state.me.id ? { path } : { path, child: id });

// blob: the square jpeg from the crop sheet. The old file goes only after the new one is set.
export async function setMyPhoto(blob, id = state.me.id) {
  const old = person(id)?.photo_path;
  const path = `${id}/${crypto.randomUUID()}.jpg`;
  must(await sb.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg' }));
  try {
    must(await sb.rpc('set_my_photo', argsFor(id, path)));
  } catch (e) {
    await sb.storage.from(BUCKET).remove([path]);
    throw e;
  }
  if (old) await sb.storage.from(BUCKET).remove([old]);
  await loadAll();
}

export async function removeMyPhoto(id = state.me.id) {
  const old = person(id)?.photo_path;
  must(await sb.rpc('set_my_photo', argsFor(id, null)));
  if (old) { urls.delete(old); await sb.storage.from(BUCKET).remove([old]); }
  await loadAll();
}
