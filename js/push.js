// Push notices for new chat messages: service worker, subscribe/unsubscribe, trigger after sending.
// The server (Edge Function notify) decides who gets a notice; the list owner never does.
import { sb } from './supa.js';

const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

export const pushSupported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

let registration = null;

// Registers the service worker (it only shows notices, it does not cache anything).
export async function startWorker(onOpenChat) {
  if (!('serviceWorker' in navigator)) return;
  try {
    registration = await navigator.serviceWorker.register('./sw.js');
    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data?.type === 'open' && typeof event.data.url === 'string') onOpenChat(event.data.url);
    });
    await refreshSubscription();
  } catch (error) {
    console.warn('service worker failed', error);
  }
}

// 'on' | 'off' | 'denied' | 'install-first' (iPhone outside the home screen app) | 'unsupported'
export async function pushStatus() {
  if (!pushSupported) return isApple && !standalone ? 'install-first' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const sub = await currentSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

async function currentSubscription() {
  const reg = registration || await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

async function serverKey() {
  const { data, error } = await sb.functions.invoke('notify', { body: { key: true } });
  if (error || !data?.publicKey) throw error || new Error('no push key');
  return data.publicKey;
}

function keyBytes(base64url) {
  const plain = atob(base64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((base64url.length + 3) % 4));
  return Uint8Array.from(plain, (char) => char.charCodeAt(0));
}

async function save(sub) {
  const json = sub.toJSON();
  const { error } = await sb.rpc('save_push', {
    sub_endpoint: json.endpoint, sub_p256dh: json.keys.p256dh, sub_auth: json.keys.auth,
  });
  if (error) throw error;
}

// Must run from a tap (the browser asks for permission).
export async function enablePush() {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission;
  const reg = registration || await navigator.serviceWorker.ready;
  const key = keyBytes(await serverKey());
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub, key)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await save(sub);
  return 'granted';
}

export async function disablePush() {
  const sub = await currentSubscription();
  if (!sub) return;
  await sb.rpc('delete_push', { sub_endpoint: sub.endpoint });
  await sub.unsubscribe();
}

function sameKey(sub, key) {
  const current = sub.options?.applicationServerKey;
  if (!current) return true;
  const bytes = new Uint8Array(current);
  return bytes.length === key.length && bytes.every((b, i) => b === key[i]);
}

// On every start: tell the server this device still wants notices (and for which person).
async function refreshSubscription() {
  if (!pushSupported || Notification.permission !== 'granted') return;
  const sub = await currentSubscription();
  if (sub) await save(sub).catch((error) => console.warn('push refresh failed', error));
}

// After sending a message. Fire and forget: a missing notice must never block the chat.
export function notifyOthers(messageId) {
  sb.functions.invoke('notify', { body: { message: messageId } }).catch(() => {});
}

// The same for a chat between two (031): only the other one gets it.
export function notifyDirect(messageId) {
  sb.functions.invoke('notify', { body: { dm: messageId } }).catch(() => {});
}

// After an admin wrote a note to everyone and ticked the push (026): once per note, without its text.
export function notifyNews(newsId) {
  sb.functions.invoke('notify', { body: { news: newsId } }).catch(() => {});
}
