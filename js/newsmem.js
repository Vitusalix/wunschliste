// Which news (026) this device has seen. Only on the device: the database does not know who read what.
// The memory is one point in time: everything up to it counts as seen. Tapping the banner away or opening the page
// with all news moves it on. Who opens the app for the first time gets none of the old news as a banner.
// news: newest first, as loaded (js/store.js). Test: node js/newsmem.test.mjs

// The first memory of a device: everything that is there now counts as seen.
export const firstSeen = (news) => news[0]?.created_at || '';

// The newest note after `seen`, or null. A changed note (updated_at) does not come back.
export function bannerNews(news, seen) {
  const newest = news[0];
  return newest && newest.created_at > (seen || '') ? newest : null;
}

// After tapping away or reading them all: up to the newest one.
export const seenUpTo = (news, seen) => (news[0] && news[0].created_at > (seen || '') ? news[0].created_at : seen || '');
