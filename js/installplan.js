// Decisions of the install help, without any browser access so they can be tested: node js/installplan.test.mjs

export const WAIT_SECONDS = 30; // for the browser's offer, then the drawn steps take over
export const INSTALL_SECONDS = 20; // for "installed", then the page stops waiting for it

// Which drawn steps fit: 'chrome' (also Edge, Opera, Brave …), 'samsung', 'firefox', 'ios', 'desktop', or a window
// inside another app ('android-inapp', 'ios-inapp'), where nothing can be installed at all.
export function browserKind({ ua = '', platform = '', touchPoints = 0 } = {}) {
  const insideApp = /FBAN|FBAV|FB_IAB|Instagram|MicroMessenger|Snapchat/.test(ua);
  if (/iPhone|iPad|iPod/.test(ua) || (platform === 'MacIntel' && touchPoints > 1)) {
    return insideApp || !/Safari\//.test(ua) ? 'ios-inapp' : 'ios';
  }
  if (!/Android/.test(ua)) return 'desktop';
  if (insideApp || /; wv\)/.test(ua)) return 'android-inapp';
  if (/SamsungBrowser/.test(ua)) return 'samsung';
  return /Firefox|Fennec/.test(ua) ? 'firefox' : 'chrome';
}

// What is remembered on the device: '' (never invited), 'pending', 'later', 'done'.
export function afterInvite(choice) {
  return choice === 'later' || choice === 'done' ? choice : 'pending';
}

// The page opens by itself only for people who have just been invited, on a phone, and not inside the app itself.
export function shouldOffer({ choice, standalone, kind }) {
  return choice === 'pending' && !standalone && kind !== 'desktop';
}

// step: where the person is. 'going' = tapped the big button, but the browser has not made its offer yet.
export function screenFor({ standalone, step, offer, canOffer, waited }) {
  if (standalone) return 'inside';
  if (step !== 'going') return step;
  if (offer) return 'ready';
  return canOffer && waited < WAIT_SECONDS ? 'wait' : 'manual';
}

export function afterAsking(answer) {
  if (answer === 'accepted') return 'installing';
  return answer === 'dismissed' ? 'dismissed' : 'manual';
}
