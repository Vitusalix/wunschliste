// Amazon pages have no og:image. The address of the main picture stands in a script of the page the function has loaded
// anyway, small (350 pixels), and next to the picture itself a big one. Only Amazon pages, only pictures from Amazon's
// picture server, only addresses the page names itself. Test: node supabase/functions/link-preview/shopimage.test.mjs
const SHOP = /^(?:[a-z0-9-]+\.)*amazon\.(?:[a-z]{2,3}|com?\.[a-z]{2})$/;
const PICTURES = 'm.media-amazon.com';

function picture(text: string): URL | null {
  try {
    const url = new URL(text);
    return url.protocol === 'https:' && url.host === PICTURES && url.pathname.startsWith('/images/I/') ? url : null;
  } catch {
    return null;
  }
}

function unquote(quoted: string): string {
  try { return JSON.parse(quoted); } catch { return ''; }
}

// The same picture in another size only differs after the first dot: /images/I/51abc._AC_UF350,350_QL50_.jpg
const nameOf = (url: URL) => url.pathname.split('.')[0];

export function amazonImage(html: string, host: string): string | null {
  if (!SHOP.test(host.toLowerCase())) return null;
  for (const [, quoted] of html.matchAll(/"landingImageUrl"\s*:\s*("[^"\r\n]{1,600}")/g)) {
    const small = picture(unquote(quoted));
    if (!small) continue;
    for (const [, address] of html.matchAll(/data-a-image-name="mainImage"\s+data-a-hires="([^"\r\n]{1,600})"/g)) {
      const big = picture(address);
      if (big && nameOf(big) === nameOf(small)) return big.href;
    }
    return small.href;
  }
  return null;
}
